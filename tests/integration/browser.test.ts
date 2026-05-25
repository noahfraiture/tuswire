import { expect, test, type Page } from "@playwright/test";
import {
    spawn,
    type ChildProcessWithoutNullStreams,
} from "node:child_process";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { tmpdir } from "node:os";
import { mkdtemp, readFile, readdir, rm } from "node:fs/promises";
import { dirname, extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";

type RecordedEvent = {
    name: string;
    state: string;
    uploadUrl: string | null;
    error: string | null;
    fileName: string | null;
};

type UploadRecord = {
    id: string;
    chunks: Buffer[];
    deleted: boolean;
    headers: IncomingMessage["headers"];
    length: number;
    metadata: Record<string, string>;
    offset: number;
    patchStarted: number;
};

type TestServer = {
    baseURL: string;
    close: () => Promise<void>;
    requests: Array<{ method: string; path: string }>;
    uploads: Map<string, UploadRecord>;
    reset: () => void;
};

type TusdServer = {
    baseURL: string;
    close: () => Promise<void>;
    uploadDir: string;
};

declare global {
    interface Window {
        __tuswireEvents: RecordedEvent[];
        installUploadFixture: (
            html: string,
            options?: { bind?: boolean },
        ) => void;
        recordTuswireEvents: (root: Element) => void;
    }
}

const rootDir = normalize(join(dirname(fileURLToPath(import.meta.url)), "../.."));
const tusdModule = "github.com/tus/tusd/v2/cmd/tusd@v2.9.2";
const pageErrors = new WeakMap<Page, string[]>();
let server: TestServer;

test.beforeAll(async () => {
    server = await startTestServer();
});

test.afterAll(async () => {
    await server.close();
});

test.beforeEach(() => {
    server.reset();
});

test("standalone browser bundle uploads from declarative action attributes", async ({
    page,
}) => {
    await openGlobalPage(page);
    await installFixture(
        page,
        `
            <form tus-upload tus-endpoint="/files/" tus-metadata='{"kind":"global"}' tus-headers='{"x-upload-kind":"global"}'>
                <input type="file" tus-file>
                <button type="button" tus-start>Upload</button>
            </form>
        `,
    );

    await page.setInputFiles("[tus-file]", {
        name: "global.txt",
        mimeType: "text/plain",
        buffer: Buffer.from("hello from global"),
    });
    await page.click("[tus-start]");
    await waitForBrowserEvent(page, "tus:complete");

    const events = await readBrowserEvents(page);
    const upload = onlyUpload();
    expect(events.map((event) => event.name)).toEqual([
        "tus:selected",
        "tus:start",
        "tus:complete",
    ]);
    expect(events[events.length - 1]).toMatchObject({
        state: "complete",
        error: null,
        fileName: "global.txt",
    });
    expect(Buffer.concat(upload.chunks).toString()).toBe("hello from global");
    expect(upload.metadata).toEqual({ kind: "global" });
    expect(upload.headers["x-upload-kind"]).toBe("global");
});

test("standalone browser bundle binds upload roots already in the document", async ({
    page,
}) => {
    await openGlobalInitialPage(page);

    await page.setInputFiles("[tus-file]", {
        name: "initial.txt",
        mimeType: "text/plain",
        buffer: Buffer.from("hello from initial markup"),
    });
    await page.click("[tus-start]");
    await waitForBrowserEvent(page, "tus:complete");

    const events = await readBrowserEvents(page);
    const upload = onlyUpload();
    expect(events.map((event) => event.name)).toEqual([
        "tus:selected",
        "tus:start",
        "tus:complete",
    ]);
    expect(Buffer.concat(upload.chunks).toString()).toBe(
        "hello from initial markup",
    );
});

test("standalone browser bundle uploads to tusd", async ({ page }) => {
    const tusd = await startTusdServer();

    try {
        await openGlobalPage(page);
        await installFixture(
            page,
            `
                <form tus-upload tus-endpoint="${tusd.baseURL}/files/" tus-metadata='{"kind":"tusd"}'>
                    <input type="file" tus-file>
                    <button type="button" tus-start>Upload</button>
                </form>
            `,
        );

        await page.setInputFiles("[tus-file]", {
            name: "tusd.txt",
            mimeType: "text/plain",
            buffer: Buffer.from("hello from tusd"),
        });
        await page.click("[tus-start]");
        await waitForBrowserEvent(page, "tus:complete");

        await expect
            .poll(async () => (await readTusdUpload(tusd)).body.toString())
            .toBe("hello from tusd");

        const upload = await readTusdUpload(tusd);
        expect(upload.metadata).toMatchObject({ kind: "tusd" });
    } finally {
        await tusd.close();
    }
});

test("ESM build exposes command functions that accept browser events", async ({
    page,
}) => {
    await openEsmPage(page);
    await installFixture(
        page,
        `
            <form tus-upload tus-endpoint="/files/">
                <input type="file" tus-file>
                <button type="button" id="command-start">Upload</button>
            </form>
        `,
        { bind: true },
    );
    await page.evaluate(() => {
        document
            .querySelector("#command-start")!
            .addEventListener("click", (event) => {
                void window.tuswire.start(event);
            });
    });

    await page.setInputFiles("[tus-file]", {
        name: "esm.txt",
        mimeType: "text/plain",
        buffer: Buffer.from("hello from esm"),
    });
    await page.click("#command-start");
    await waitForBrowserEvent(page, "tus:complete");

    const upload = onlyUpload();
    expect(Buffer.concat(upload.chunks).toString()).toBe("hello from esm");
});

test("ESM import leaves declarative actions inert until explicitly bound", async ({
    page,
}) => {
    await openEsmPage(page);
    await installFixture(
        page,
        `
            <form tus-upload tus-endpoint="/files/">
                <input type="file" tus-file>
                <button type="button" tus-start>Upload</button>
            </form>
        `,
    );

    await page.setInputFiles("[tus-file]", {
        name: "inert.txt",
        mimeType: "text/plain",
        buffer: Buffer.from("not uploaded yet"),
    });
    await page.click("[tus-start]");

    await page.waitForTimeout(300);
    expect(server.uploads.size).toBe(0);

    await page.evaluate(() => {
        window.tuswire.bindUpload(document.querySelector("[tus-upload]")!);
    });
    await page.setInputFiles("[tus-file]", {
        name: "bound.txt",
        mimeType: "text/plain",
        buffer: Buffer.from("uploaded after explicit bind"),
    });
    await page.click("[tus-start]");
    await waitForBrowserEvent(page, "tus:complete");

    const upload = onlyUpload();
    expect(Buffer.concat(upload.chunks).toString()).toBe(
        "uploaded after explicit bind",
    );
});

test("standalone browser bundle emits an error when upload creation fails", async ({
    page,
}) => {
    await openGlobalPage(page);
    await installFixture(
        page,
        `
            <form tus-upload tus-endpoint="/files/" tus-headers='{"x-test-fail-create":"true"}'>
                <input type="file" tus-file>
                <button type="button" tus-start>Upload</button>
            </form>
        `,
    );

    await page.setInputFiles("[tus-file]", {
        name: "failure.txt",
        mimeType: "text/plain",
        buffer: Buffer.from("will not be stored"),
    });
    await page.click("[tus-start]");
    await waitForBrowserEvent(page, "tus:error");

    const events = await readBrowserEvents(page);
    expect(events.map((event) => event.name)).toEqual([
        "tus:selected",
        "tus:start",
        "tus:error",
    ]);
    expect(events[events.length - 1]).toMatchObject({
        state: "error",
        fileName: "failure.txt",
    });
    expect(server.uploads.size).toBe(0);
});

test("standalone browser bundle can pause and resume an active upload", async ({
    page,
}) => {
    await openGlobalPage(page);
    await installFixture(
        page,
        `
            <form tus-upload tus-endpoint="/files/" tus-chunk-size="64kb" tus-headers='{"x-test-delay-patch":"true"}'>
                <input type="file" tus-file>
                <button type="button" tus-start>Upload</button>
                <button type="button" tus-pause>Pause</button>
                <button type="button" tus-resume>Resume</button>
            </form>
        `,
    );

    const fileBody = Buffer.alloc(128 * 1024, "r");
    await page.setInputFiles("[tus-file]", {
        name: "pause-resume.txt",
        mimeType: "text/plain",
        buffer: fileBody,
    });
    await page.click("[tus-start]");
    await expect
        .poll(() =>
            Array.from(server.uploads.values()).some(
                (upload) => upload.patchStarted > 0,
            ),
        )
        .toBe(true);
    await page.click("[tus-pause]");
    await waitForBrowserEvent(page, "tus:pause");
    await page.click("[tus-resume]");
    await waitForBrowserEvent(page, "tus:complete");

    const events = await readBrowserEvents(page);
    const upload = onlyUpload();
    expect(events.map((event) => event.name)).toEqual([
        "tus:selected",
        "tus:start",
        "tus:pause",
        "tus:resume",
        "tus:complete",
    ]);
    expect(upload.deleted).toBe(false);
    expect(Buffer.concat(upload.chunks)).toEqual(fileBody);
});

test("standalone browser bundle can cancel and terminate an active upload", async ({
    page,
}) => {
    await openGlobalPage(page);
    await installFixture(
        page,
        `
            <form tus-upload tus-endpoint="/files/" tus-headers='{"x-test-delay-patch":"true"}'>
                <input type="file" tus-file>
                <button type="button" tus-start>Upload</button>
                <button type="button" tus-cancel>Cancel</button>
            </form>
        `,
    );

    await page.setInputFiles("[tus-file]", {
        name: "cancel.txt",
        mimeType: "text/plain",
        buffer: Buffer.alloc(512 * 1024, "x"),
    });
    await page.click("[tus-start]");
    await expect
        .poll(() =>
            Array.from(server.uploads.values()).some(
                (upload) => upload.patchStarted > 0,
            ),
        )
        .toBe(true);
    await page.click("[tus-cancel]");
    await waitForBrowserEvent(page, "tus:cancel");

    const upload = onlyUpload();
    expect(upload.deleted).toBe(true);
});

async function openGlobalPage(page: Page): Promise<void> {
    trackPageErrors(page);
    await page.goto(`${server.baseURL}/global.html`);
    await page.waitForFunction(() => window.tuswire);
}

async function openGlobalInitialPage(page: Page): Promise<void> {
    trackPageErrors(page);
    await page.goto(`${server.baseURL}/global-initial.html`);
    await page.waitForFunction(() => window.tuswire);
}

async function openEsmPage(page: Page): Promise<void> {
    trackPageErrors(page);

    await page.goto(`${server.baseURL}/esm.html`);

    try {
        await page.waitForFunction(() => window.tuswire);
    } catch (error) {
        throw new Error(
            `${error instanceof Error ? error.message : String(error)}\n` +
                `pageErrors=${JSON.stringify(pageErrors.get(page) ?? [])}\n` +
                `requests=${JSON.stringify(server.requests)}`,
        );
    }
}

function trackPageErrors(page: Page): void {
    if (pageErrors.has(page)) {
        return;
    }

    const errors: string[] = [];
    pageErrors.set(page, errors);
    page.on("pageerror", (error) => {
        errors.push(error.message);
    });
    page.on("console", (message) => {
        if (message.type() === "error") {
            errors.push(message.text());
        }
    });
}

async function installFixture(
    page: Page,
    html: string,
    options?: { bind?: boolean },
): Promise<void> {
    await page.evaluate(
        ({ markup, fixtureOptions }) =>
            window.installUploadFixture(markup, fixtureOptions),
        { markup: html, fixtureOptions: options },
    );
}

async function readBrowserEvents(page: Page): Promise<RecordedEvent[]> {
    return page.evaluate(() => window.__tuswireEvents);
}

async function waitForBrowserEvent(page: Page, name: string): Promise<void> {
    try {
        await expect
            .poll(async () =>
                (await readBrowserEvents(page)).map((event) => event.name),
            )
            .toContain(name);
    } catch (error) {
        const events = await readBrowserEvents(page);
        const uploads = Array.from(server.uploads.values()).map((upload) => ({
            deleted: upload.deleted,
            headers: {
                tus: upload.headers["tus-resumable"],
                draft: upload.headers["upload-draft-interop-version"],
                length: upload.headers["upload-length"],
                complete: upload.headers["upload-complete"],
            },
            id: upload.id,
            offset: upload.offset,
            patchStarted: upload.patchStarted,
        }));
        const requestSummary = server.requests.reduce<Record<string, number>>(
            (summary, request) => {
                const key = `${request.method} ${request.path}`;
                summary[key] = (summary[key] ?? 0) + 1;
                return summary;
            },
            {},
        );

        throw new Error(
            `${error instanceof Error ? error.message : String(error)}\n` +
                `events=${JSON.stringify(events)}\n` +
                `pageErrors=${JSON.stringify(pageErrors.get(page) ?? [])}\n` +
                `requests=${JSON.stringify(requestSummary)}\n` +
                `uploads=${JSON.stringify(uploads)}`,
        );
    }
}

function onlyUpload(): UploadRecord {
    const uploads = Array.from(server.uploads.values());
    expect(uploads).toHaveLength(1);
    return uploads[0];
}

async function startTusdServer(): Promise<TusdServer> {
    const uploadDir = await mkdtemp(join(tmpdir(), "tuswire-tusd-"));
    const port = await unusedTcpPort();
    const baseURL = `http://127.0.0.1:${port}`;
    const logs: string[] = [];
    const child = spawnTusd(port, uploadDir);

    child.stdout.on("data", (chunk) => {
        logs.push(chunk.toString());
    });
    child.stderr.on("data", (chunk) => {
        logs.push(chunk.toString());
    });

    try {
        await waitForTusd(baseURL, child, logs);
    } catch (error) {
        await closeTusd(child);
        await rm(uploadDir, { force: true, recursive: true });
        throw error;
    }

    return {
        baseURL,
        close: async () => {
            await closeTusd(child);
            await rm(uploadDir, { force: true, recursive: true });
        },
        uploadDir,
    };
}

function spawnTusd(
    port: number,
    uploadDir: string,
): ChildProcessWithoutNullStreams {
    const tusdArgs = [
        "-host=127.0.0.1",
        `-port=${port}`,
        "-base-path=/files/",
        `-upload-dir=${uploadDir}`,
        "-show-startup-logs=false",
        "-verbose=false",
    ];

    if (process.env.TUSD_BIN) {
        return spawn(process.env.TUSD_BIN, tusdArgs);
    }

    return spawn("go", ["run", tusdModule, ...tusdArgs]);
}

async function waitForTusd(
    baseURL: string,
    child: ChildProcessWithoutNullStreams,
    logs: string[],
): Promise<void> {
    let exited: { code: number | null; signal: NodeJS.Signals | null } | null =
        null;
    child.once("exit", (code, signal) => {
        exited = { code, signal };
    });

    const deadline = Date.now() + 30_000;

    while (Date.now() < deadline) {
        if (exited) {
            throw new Error(
                `tusd exited before startup: ${JSON.stringify(exited)}\n${logs.join("")}`,
            );
        }

        const ready = await fetch(`${baseURL}/files/`, {
            method: "OPTIONS",
        })
            .then((response) => response.ok)
            .catch(() => false);

        if (ready) {
            return;
        }

        await delay(100);
    }

    throw new Error(`tusd did not start within 30000ms\n${logs.join("")}`);
}

async function closeTusd(
    child: ChildProcessWithoutNullStreams,
): Promise<void> {
    if (child.exitCode !== null || child.signalCode !== null) {
        return;
    }

    const exited = new Promise<void>((resolve) => {
        child.once("exit", () => resolve());
    });

    child.kill("SIGTERM");
    await Promise.race([
        exited,
        delay(5_000).then(() => {
            child.kill("SIGKILL");
        }),
    ]);
}

async function unusedTcpPort(): Promise<number> {
    const httpServer = createServer();

    await new Promise<void>((resolve) => {
        httpServer.listen(0, "127.0.0.1", resolve);
    });

    const address = httpServer.address();

    await new Promise<void>((resolve, reject) => {
        httpServer.close((error) => {
            if (error) {
                reject(error);
                return;
            }

            resolve();
        });
    });

    if (!address || typeof address === "string") {
        throw new Error("port probe did not bind to a TCP address");
    }

    return address.port;
}

async function readTusdUpload(
    tusd: TusdServer,
): Promise<{ body: Buffer; metadata: Record<string, string> }> {
    const entries = await readdir(tusd.uploadDir);
    const uploadNames = entries.filter(
        (name) => !name.endsWith(".info") && !name.endsWith(".lock"),
    );

    expect(uploadNames).toHaveLength(1);

    const uploadName = uploadNames[0];
    const body = await readFile(join(tusd.uploadDir, uploadName));
    const info = JSON.parse(
        await readFile(join(tusd.uploadDir, `${uploadName}.info`), "utf8"),
    ) as { MetaData?: Record<string, string>; metadata?: Record<string, string> };

    return {
        body,
        metadata: info.MetaData ?? info.metadata ?? {},
    };
}

function delay(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
}

async function startTestServer(): Promise<TestServer> {
    const uploads = new Map<string, UploadRecord>();
    const requests: Array<{ method: string; path: string }> = [];
    let nextUploadId = 1;

    const routeRequest = async (
        request: IncomingMessage,
        response: ServerResponse,
    ): Promise<void> => {
        const origin = `http://${request.headers.host}`;
        const url = new URL(request.url ?? "/", origin);
        requests.push({ method: request.method ?? "GET", path: url.pathname });

        if (request.method === "GET" && url.pathname === "/global.html") {
            sendHtml(response, globalPageHtml());
            return;
        }

        if (
            request.method === "GET" &&
            url.pathname === "/global-initial.html"
        ) {
            sendHtml(
                response,
                globalPageHtml(`
                    <form tus-upload tus-endpoint="/files/">
                        <input type="file" tus-file>
                        <button type="button" tus-start>Upload</button>
                    </form>
                `),
            );
            return;
        }

        if (request.method === "GET" && url.pathname === "/esm.html") {
            sendHtml(response, esmPageHtml());
            return;
        }

        if (request.method === "GET" && url.pathname.startsWith("/dist/")) {
            await sendFile(response, join(rootDir, url.pathname.slice(1)));
            return;
        }

        if (
            request.method === "GET" &&
            url.pathname.startsWith("/tus-js-client/")
        ) {
            await sendFile(
                response,
                join(
                    rootDir,
                    "node_modules",
                    "tus-js-client",
                    url.pathname.slice("/tus-js-client/".length),
                ),
            );
            return;
        }

        if (
            request.method === "GET" &&
            url.pathname === "/vendor/js-base64/base64.mjs"
        ) {
            await sendPnpmPackageFile(response, "js-base64", "base64.mjs");
            return;
        }

        if (
            request.method === "GET" &&
            url.pathname === "/vendor/url-parse.js"
        ) {
            response.writeHead(200, {
                "content-type": "application/javascript; charset=utf-8",
            });
            response.end(`
                export default function UrlParse(link, origin) {
                    const base = origin && !/^[a-z][a-z\\d+.-]*:/i.test(origin)
                        ? new globalThis.URL(origin, window.location.href).toString()
                        : origin;

                    return new globalThis.URL(link, base);
                }
            `);
            return;
        }

        if (request.method === "OPTIONS" && url.pathname.startsWith("/files")) {
            response.writeHead(204, tusHeaders());
            response.end();
            return;
        }

        if (request.method === "POST" && url.pathname === "/files/") {
            await readBody(request);

            if (request.headers["x-test-fail-create"] === "true") {
                response.writeHead(400, tusHeaders());
                response.end();
                return;
            }

            const id = String(nextUploadId++);
            const upload: UploadRecord = {
                id,
                chunks: [],
                deleted: false,
                headers: request.headers,
                length: Number(request.headers["upload-length"] ?? 0),
                metadata: parseMetadata(request.headers["upload-metadata"]),
                offset: 0,
                patchStarted: 0,
            };
            uploads.set(id, upload);
            response.writeHead(201, {
                ...tusHeaders(),
                Location: `${origin}/files/${id}`,
            });
            response.end();
            return;
        }

        const uploadMatch = url.pathname.match(/^\/files\/([^/]+)$/);

        if (!uploadMatch) {
            response.writeHead(404);
            response.end();
            return;
        }

        const upload = uploads.get(uploadMatch[1]);

        if (!upload) {
            response.writeHead(404);
            response.end();
            return;
        }

        if (request.method === "HEAD") {
            response.writeHead(200, {
                ...tusHeaders(),
                "Upload-Length": String(upload.length),
                "Upload-Offset": String(upload.offset),
            });
            response.end();
            return;
        }

        if (request.method === "PATCH") {
            upload.patchStarted += 1;
            const chunks = await readBody(request);
            upload.chunks.push(...chunks);
            upload.offset += chunks.reduce((sum, chunk) => sum + chunk.length, 0);

            if (request.headers["x-test-delay-patch"] === "true") {
                await new Promise((resolve) => setTimeout(resolve, 1_000));
            }

            if (response.destroyed) {
                return;
            }

            response.writeHead(204, {
                ...tusHeaders(),
                "Upload-Offset": String(upload.offset),
            });
            response.end();
            return;
        }

        if (request.method === "DELETE") {
            upload.deleted = true;
            response.writeHead(204, tusHeaders());
            response.end();
            return;
        }

        response.writeHead(405);
        response.end();
    };

    const httpServer = createServer(async (request, response) => {
        try {
            await routeRequest(request, response);
        } catch (error) {
            response.writeHead(500, { "content-type": "text/plain" });
            response.end(error instanceof Error ? error.message : String(error));
        }
    });

    await new Promise<void>((resolve) => {
        httpServer.listen(0, "127.0.0.1", resolve);
    });

    const address = httpServer.address();

    if (!address || typeof address === "string") {
        throw new Error("test server did not bind to a TCP address");
    }

    return {
        baseURL: `http://127.0.0.1:${address.port}`,
        close: () =>
            new Promise((resolve, reject) => {
                httpServer.close((error) => {
                    if (error) {
                        reject(error);
                        return;
                    }

                    resolve();
                });
            }),
        uploads,
        requests,
        reset: () => {
            uploads.clear();
            requests.length = 0;
            nextUploadId = 1;
        },
    };
}

async function readBody(request: IncomingMessage): Promise<Buffer[]> {
    const chunks: Buffer[] = [];

    for await (const chunk of request) {
        chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
    }

    return chunks;
}

async function sendFile(
    response: ServerResponse,
    filePath: string,
): Promise<void> {
    const body = await readFile(filePath);
    response.writeHead(200, {
        "content-type": contentType(filePath),
    });
    response.end(body);
}

async function sendPnpmPackageFile(
    response: ServerResponse,
    packageName: string,
    relativePath: string,
): Promise<void> {
    const pnpmDir = join(rootDir, "node_modules", ".pnpm");
    const entry = (await readdir(pnpmDir)).find((name) =>
        name.startsWith(`${packageName}@`),
    );

    if (!entry) {
        throw new Error(`Could not find ${packageName} in pnpm store`);
    }

    await sendFile(
        response,
        join(pnpmDir, entry, "node_modules", packageName, relativePath),
    );
}

function sendHtml(response: ServerResponse, html: string): void {
    response.writeHead(200, { "content-type": "text/html; charset=utf-8" });
    response.end(html);
}

function contentType(filePath: string): string {
    switch (extname(filePath)) {
        case ".html":
            return "text/html; charset=utf-8";
        case ".js":
        case ".mjs":
            return "application/javascript; charset=utf-8";
        case ".map":
            return "application/json; charset=utf-8";
        default:
            return "application/octet-stream";
    }
}

function tusHeaders(): Record<string, string> {
    return {
        "Access-Control-Expose-Headers":
            "Location,Tus-Resumable,Upload-Length,Upload-Offset",
        "Tus-Resumable": "1.0.0",
    };
}

function parseMetadata(
    value: string | string[] | undefined,
): Record<string, string> {
    if (!value || Array.isArray(value)) {
        return {};
    }

    return Object.fromEntries(
        value.split(",").map((entry) => {
            const [key, encodedValue] = entry.trim().split(" ");
            return [
                key,
                Buffer.from(encodedValue ?? "", "base64").toString("utf8"),
            ];
        }),
    );
}

function globalPageHtml(fixture = ""): string {
    return `
        <!doctype html>
        <meta charset="utf-8">
        <div id="fixture">${fixture}</div>
        <script src="/dist/tuswire.global.js"></script>
        <script>${pageHelpers()}</script>
    `;
}

function esmPageHtml(): string {
    return `
        <!doctype html>
        <meta charset="utf-8">
        <script type="importmap">
            {
                "imports": {
                    "js-base64": "/vendor/js-base64/base64.mjs",
                    "tus-js-client": "/tus-js-client/lib.esm/browser/index.js",
                    "url-parse": "/vendor/url-parse.js"
                }
            }
        </script>
        <div id="fixture"></div>
        <script type="module">
            import * as tuswire from "/dist/index.js";
            window.tuswire = tuswire;
            ${pageHelpers()}
        </script>
    `;
}

function pageHelpers(): string {
    return `
        window.__tuswireEvents = [];
        const recordedRoots = new WeakSet();
        window.recordTuswireEvents = (root) => {
            if (recordedRoots.has(root)) {
                return;
            }

            recordedRoots.add(root);

            for (const name of [
                "tus:selected",
                "tus:start",
                "tus:pause",
                "tus:resume",
                "tus:complete",
                "tus:error",
                "tus:cancel",
                "tus:reset",
            ]) {
                root.addEventListener(name, (event) => {
                    window.__tuswireEvents.push({
                        name,
                        state: event.detail.state,
                        uploadUrl: event.detail.uploadUrl,
                        error: event.detail.error?.message ?? null,
                        fileName: event.detail.file?.name ?? null,
                    });
                });
            }
        };

        window.installUploadFixture = (html, options = {}) => {
            document.querySelector("#fixture").innerHTML = html;
            const root = document.querySelector("[tus-upload]");

            if (!root) {
                throw new Error("fixture did not include [tus-upload]");
            }

            window.recordTuswireEvents(root);

            if (options.bind) {
                window.tuswire.bindUpload(root);
            }
        };

        const existingRoot = document.querySelector("[tus-upload]");

        if (existingRoot) {
            window.recordTuswireEvents(existingRoot);
        }
    `;
}

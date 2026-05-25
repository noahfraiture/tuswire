import { beforeEach, describe, expect, it, vi } from "vitest";
import type { EventDetail, EventName } from "./types";

type UploadOptions = {
    endpoint?: string | null;
    chunkSize?: number;
    metadata?: Record<string, string>;
    headers?: Record<string, string>;
    onSuccess?: (() => void) | null;
    onError?: ((error: Error) => void) | null;
    onUploadUrlAvailable?: (() => void) | null;
};

type PreviousUpload = {
    size: number | null;
    metadata: Record<string, string>;
    creationTime: string;
    urlStorageKey: string;
    uploadUrl: string | null;
    parallelUploadUrls: string[] | null;
};

type RecordedEvent = {
    name: EventName;
    detail: EventDetail;
};

const { MockUpload } = vi.hoisted(() => {
    class MockUpload {
        static instances: MockUpload[] = [];
        static previousUploads: PreviousUpload[] = [];
        static previousUploadsError: unknown = null;
        static onFindPreviousUploads:
            | ((upload: MockUpload) => void | Promise<void>)
            | null = null;
        static callOrder: string[] = [];
        static startError: unknown = null;

        file: unknown;
        options: UploadOptions;
        url: string | null = null;
        start = vi.fn(() => {
            MockUpload.callOrder.push("start");

            if (MockUpload.startError) {
                const error = MockUpload.startError;
                MockUpload.startError = null;
                throw error;
            }
        });
        abort = vi.fn(async () => {});
        findPreviousUploads = vi.fn(async (): Promise<PreviousUpload[]> => {
            MockUpload.callOrder.push("findPreviousUploads");
            await MockUpload.onFindPreviousUploads?.(this);

            if (MockUpload.previousUploadsError) {
                const error = MockUpload.previousUploadsError;
                MockUpload.previousUploadsError = null;
                throw error;
            }

            return MockUpload.previousUploads;
        });
        resumeFromPreviousUpload = vi.fn(() => {
            MockUpload.callOrder.push("resumeFromPreviousUpload");
        });

        constructor(file: unknown, options: UploadOptions) {
            this.file = file;
            this.options = options;
            MockUpload.instances.push(this);
        }

        static reset(): void {
            MockUpload.instances = [];
            MockUpload.previousUploads = [];
            MockUpload.previousUploadsError = null;
            MockUpload.onFindPreviousUploads = null;
            MockUpload.callOrder = [];
            MockUpload.startError = null;
        }
    }

    return { MockUpload };
});

vi.mock("tus-js-client", () => ({
    Upload: MockUpload,
    canStoreURLs: true,
    defaultOptions: {},
    isSupported: true,
}));

import { Controller } from "./controller";

describe("Controller upload actions", () => {
    beforeEach(() => {
        document.body.innerHTML = "";
        MockUpload.reset();
    });

    it("starts a selected file upload with the root configuration", async () => {
        const { root, fileInput } = renderUploadRoot({
            rootAttributes:
                'tus-chunk-size="16mb" tus-metadata=\'{"name":"avatar"}\' tus-headers=\'{"authorization":"Bearer token"}\'',
        });
        const controller = new Controller(root);
        const events = recordEvents(root, ["tus:selected", "tus:start"]);
        const file = selectFile(fileInput);

        await controller.start();

        expect(MockUpload.instances).toHaveLength(1);
        expect(MockUpload.instances[0].file).toBe(file);
        expect(MockUpload.instances[0].options).toMatchObject({
            endpoint: "/files/",
            chunkSize: 16 * 1024 * 1024,
            metadata: { name: "avatar" },
            headers: { authorization: "Bearer token" },
        });
        expect(MockUpload.instances[0].start).toHaveBeenCalledOnce();
        expect(events.map((event) => event.name)).toEqual([
            "tus:selected",
            "tus:start",
        ]);
        expect(events[events.length - 1].detail).toMatchObject({
            state: "uploading",
            file,
            upload: MockUpload.instances[0],
            uploadUrl: null,
            error: null,
        });
    });

    it("reports an error instead of starting when no file is selected", async () => {
        const { root } = renderUploadRoot();
        const controller = new Controller(root);
        const events = recordEvents(root, ["tus:start", "tus:error"]);

        await controller.start();

        expect(MockUpload.instances).toHaveLength(0);
        expect(events).toHaveLength(1);
        expect(events[0].name).toBe("tus:error");
        expect(events[0].detail.state).toBe("error");
        expect(events[0].detail.error?.message).toContain("selected file");
    });

    it("resumes the first previous upload before starting when configured", async () => {
        const { root, fileInput } = renderUploadRoot({
            rootAttributes: "tus-resume-previous",
        });
        const controller = new Controller(root);
        const previousUpload: PreviousUpload = {
            size: 12,
            metadata: {},
            creationTime: "2026-05-23T00:00:00.000Z",
            urlStorageKey: "stored-upload",
            uploadUrl: "/files/stored-upload",
            parallelUploadUrls: null,
        };
        selectFile(fileInput);
        MockUpload.previousUploads = [previousUpload];

        await controller.start();

        const upload = MockUpload.instances[0];
        expect(upload.resumeFromPreviousUpload).toHaveBeenCalledWith(
            previousUpload,
        );
        expect(upload.start).toHaveBeenCalledOnce();
        expect(MockUpload.callOrder).toEqual([
            "findPreviousUploads",
            "resumeFromPreviousUpload",
            "start",
        ]);
    });

    it("starts normally when resume previous finds nothing stored", async () => {
        const { root, fileInput } = renderUploadRoot({
            rootAttributes: "tus-resume-previous",
        });
        const controller = new Controller(root);
        selectFile(fileInput);

        await controller.start();

        expect(
            MockUpload.instances[0].resumeFromPreviousUpload,
        ).not.toHaveBeenCalled();
        expect(MockUpload.instances[0].start).toHaveBeenCalledOnce();
    });

    it("does not start a stale upload after previous lookup resolves", async () => {
        const { root, fileInput } = renderUploadRoot({
            rootAttributes: "tus-resume-previous",
        });
        const controller = new Controller(root);
        const events = recordEvents(root, ["tus:start", "tus:reset"]);
        selectFile(fileInput);
        MockUpload.onFindPreviousUploads = async () => {
            await controller.reset();
        };

        await controller.start();

        expect(MockUpload.instances[0].start).not.toHaveBeenCalled();
        expect(controller.state).toBe("idle");
        expect(events.map((event) => event.name)).toEqual(["tus:reset"]);
    });

    it("does not override tus-js-client defaults with absent optional attributes", async () => {
        const { root, fileInput } = renderUploadRoot();
        const controller = new Controller(root);
        selectFile(fileInput);

        await controller.start();

        expect(MockUpload.instances[0].options).not.toHaveProperty("chunkSize");
        expect(MockUpload.instances[0].options).not.toHaveProperty("metadata");
        expect(MockUpload.instances[0].options).not.toHaveProperty("headers");
    });

    it("emits an error when previous upload lookup fails", async () => {
        const { root, fileInput } = renderUploadRoot({
            rootAttributes: "tus-resume-previous",
        });
        const controller = new Controller(root);
        const events = recordEvents(root, ["tus:error"]);
        selectFile(fileInput);
        MockUpload.previousUploadsError = new Error("storage unavailable");

        await controller.start();

        expect(controller.state).toBe("error");
        expect(MockUpload.instances[0].start).not.toHaveBeenCalled();
        expect(events[0].detail.error?.message).toBe("storage unavailable");
    });

    it("emits an error when tus-js-client cannot start", async () => {
        const { root, fileInput } = renderUploadRoot();
        const controller = new Controller(root);
        const events = recordEvents(root, ["tus:start", "tus:error"]);
        selectFile(fileInput);
        MockUpload.startError = new Error("start failed");

        await controller.start();

        expect(controller.state).toBe("error");
        expect(events.map((event) => event.name)).toEqual(["tus:error"]);
        expect(events[0].detail.error?.message).toBe("start failed");
    });

    it("starts automatically after file selection when configured", () => {
        const { root, fileInput } = renderUploadRoot({
            rootAttributes: "tus-auto",
        });
        new Controller(root);
        const file = selectFile(fileInput);

        expect(MockUpload.instances).toHaveLength(1);
        expect(MockUpload.instances[0].file).toBe(file);
    });

    it("marks the upload complete when tus-js-client succeeds", async () => {
        const { root, fileInput } = renderUploadRoot();
        const controller = new Controller(root);
        const events = recordEvents(root, ["tus:complete"]);
        selectFile(fileInput);
        await controller.start();
        const upload = MockUpload.instances[0];
        upload.url = "/files/upload-1";

        upload.options.onUploadUrlAvailable?.();
        upload.options.onSuccess?.();

        expect(controller.state).toBe("complete");
        expect(controller.uploadUrl).toBe("/files/upload-1");
        expect(events).toHaveLength(1);
        expect(events[0].detail).toMatchObject({
            state: "complete",
            uploadUrl: "/files/upload-1",
            error: null,
        });
    });

    it("marks the upload failed when tus-js-client errors", async () => {
        const { root, fileInput } = renderUploadRoot();
        const controller = new Controller(root);
        const events = recordEvents(root, ["tus:error"]);
        const error = new Error("network failed");
        selectFile(fileInput);
        await controller.start();

        MockUpload.instances[0].options.onError?.(error);

        expect(controller.state).toBe("error");
        expect(controller.error).toBe(error);
        expect(events).toHaveLength(1);
        expect(events[0].detail.error).toBe(error);
    });

    it("pauses an active upload without terminating it", async () => {
        const { root, fileInput } = renderUploadRoot();
        const controller = new Controller(root);
        const events = recordEvents(root, ["tus:pause"]);
        selectFile(fileInput);
        await controller.start();

        await controller.pause();

        expect(MockUpload.instances[0].abort).toHaveBeenCalledWith(false);
        expect(controller.state).toBe("paused");
        expect(events).toHaveLength(1);
        expect(events[0].detail.state).toBe("paused");
    });

    it("does not emit pause when the current upload changes while aborting", async () => {
        const { root, fileInput } = renderUploadRoot();
        const controller = new Controller(root);
        const events = recordEvents(root, ["tus:pause"]);
        selectFile(fileInput);
        await controller.start();
        MockUpload.instances[0].abort.mockImplementationOnce(async () => {
            controller.upload = null;
            controller.state = "idle";
        });

        await controller.pause();

        expect(MockUpload.instances[0].abort).toHaveBeenCalledWith(false);
        expect(controller.state).toBe("idle");
        expect(events).toHaveLength(0);
    });

    it("emits an error when pausing fails", async () => {
        const { root, fileInput } = renderUploadRoot();
        const controller = new Controller(root);
        const events = recordEvents(root, ["tus:error"]);
        selectFile(fileInput);
        await controller.start();
        MockUpload.instances[0].abort.mockRejectedValueOnce("abort failed");

        await controller.pause();

        expect(controller.state).toBe("error");
        expect(events).toHaveLength(1);
        expect(events[0].detail.error?.message).toBe("abort failed");
    });

    it("resumes a paused upload by starting the existing upload", async () => {
        const { root, fileInput } = renderUploadRoot();
        const controller = new Controller(root);
        const events = recordEvents(root, ["tus:resume"]);
        selectFile(fileInput);
        await controller.start();
        await controller.pause();
        const upload = MockUpload.instances[0];
        upload.start.mockClear();

        controller.resume();

        expect(upload.start).toHaveBeenCalledOnce();
        expect(controller.state).toBe("uploading");
        expect(events).toHaveLength(1);
        expect(events[0].detail.state).toBe("uploading");
    });

    it("emits an error when a paused upload cannot resume", async () => {
        const { root, fileInput } = renderUploadRoot();
        const controller = new Controller(root);
        const events = recordEvents(root, ["tus:resume", "tus:error"]);
        selectFile(fileInput);
        await controller.start();
        await controller.pause();
        MockUpload.startError = new Error("resume failed");

        controller.resume();

        expect(controller.state).toBe("error");
        expect(events.map((event) => event.name)).toEqual(["tus:error"]);
        expect(events[0].detail.error?.message).toBe("resume failed");
    });

    it("runs the pause command attribute", async () => {
        const { root, fileInput, buttons } = renderUploadRoot();
        const controller = new Controller(root);
        const events = recordEvents(root, ["tus:pause"]);
        selectFile(fileInput);
        await controller.start();

        buttons.pause.click();
        await Promise.resolve();
        await Promise.resolve();

        expect(MockUpload.instances[0].abort).toHaveBeenCalledWith(false);
        expect(controller.state).toBe("paused");
        expect(events).toHaveLength(1);
    });

    it("cancels an active upload by terminating it", async () => {
        const { root, fileInput } = renderUploadRoot();
        const controller = new Controller(root);
        const events = recordEvents(root, ["tus:cancel"]);
        selectFile(fileInput);
        await controller.start();
        MockUpload.instances[0].url = "/files/upload-1";
        MockUpload.instances[0].options.onUploadUrlAvailable?.();

        await controller.cancel();

        expect(MockUpload.instances[0].abort).toHaveBeenCalledWith(true);
        expect(controller.state).toBe("cancelled");
        expect(controller.upload).toBeNull();
        expect(controller.uploadUrl).toBeNull();
        expect(events).toHaveLength(1);
        expect(events[0].detail.state).toBe("cancelled");
    });

    it("does not emit cancel when the current upload changes while terminating", async () => {
        const { root, fileInput } = renderUploadRoot();
        const controller = new Controller(root);
        const events = recordEvents(root, ["tus:cancel"]);
        selectFile(fileInput);
        await controller.start();
        MockUpload.instances[0].abort.mockImplementationOnce(async () => {
            controller.upload = null;
            controller.state = "idle";
        });

        await controller.cancel();

        expect(MockUpload.instances[0].abort).toHaveBeenCalledWith(true);
        expect(controller.state).toBe("idle");
        expect(events).toHaveLength(0);
    });

    it("emits an error when cancel cannot terminate the upload", async () => {
        const { root, fileInput } = renderUploadRoot();
        const controller = new Controller(root);
        const events = recordEvents(root, ["tus:error"]);
        selectFile(fileInput);
        await controller.start();
        MockUpload.instances[0].abort.mockRejectedValueOnce(new Error("locked"));

        await controller.cancel();

        expect(controller.state).toBe("error");
        expect(controller.upload).toBe(MockUpload.instances[0]);
        expect(events[0].detail.error?.message).toBe("locked");
    });

    it("ignores stale tus callbacks after the upload is cleared", async () => {
        const { root, fileInput } = renderUploadRoot();
        const controller = new Controller(root);
        const events = recordEvents(root, ["tus:complete", "tus:error"]);
        selectFile(fileInput);
        await controller.start();
        const upload = MockUpload.instances[0];
        await controller.reset();
        upload.url = "/files/stale-upload";

        upload.options.onUploadUrlAvailable?.();
        upload.options.onSuccess?.();
        upload.options.onError?.(new Error("too late"));

        expect(controller.state).toBe("idle");
        expect(controller.uploadUrl).toBeNull();
        expect(events).toHaveLength(0);
    });

    it("resets controller state and clears the file input", async () => {
        const { root, fileInput } = renderUploadRoot();
        const controller = new Controller(root);
        const events = recordEvents(root, ["tus:reset"]);
        selectFile(fileInput);
        await controller.start();

        await controller.reset();

        expect(MockUpload.instances[0].abort).toHaveBeenCalledWith(false);
        expect(controller.state).toBe("idle");
        expect(controller.file).toBeNull();
        expect(controller.upload).toBeNull();
        expect(controller.uploadUrl).toBeNull();
        expect(controller.error).toBeNull();
        expect(fileInput.value).toBe("");
        expect(events).toHaveLength(1);
        expect(events[0].detail.state).toBe("idle");
    });

    it("emits an error when reset cannot abort the current upload", async () => {
        const { root, fileInput } = renderUploadRoot();
        const controller = new Controller(root);
        const events = recordEvents(root, ["tus:error"]);
        selectFile(fileInput);
        await controller.start();
        MockUpload.instances[0].abort.mockRejectedValueOnce(new Error("busy"));

        await controller.reset();

        expect(controller.state).toBe("error");
        expect(controller.upload).toBe(MockUpload.instances[0]);
        expect(events[0].detail.error?.message).toBe("busy");
    });

    it("resets even when there is no current upload", async () => {
        const { root } = renderUploadRoot();
        const controller = new Controller(root);
        const events = recordEvents(root, ["tus:reset"]);

        await controller.reset();

        expect(controller.state).toBe("idle");
        expect(events).toHaveLength(1);
    });

    it("returns to idle when file selection is cleared", () => {
        const { root, fileInput } = renderUploadRoot();
        const controller = new Controller(root);
        const events = recordEvents(root, ["tus:selected"]);

        Object.defineProperty(fileInput, "files", {
            configurable: true,
            value: null,
        });
        fileInput.dispatchEvent(new Event("change", { bubbles: true }));

        expect(controller.state).toBe("idle");
        expect(events[0].detail.state).toBe("idle");
    });

    it("runs the matching action when a command attribute is clicked", async () => {
        const { root, fileInput, buttons } = renderUploadRoot();
        const controller = new Controller(root);
        selectFile(fileInput);

        buttons.start.click();
        await Promise.resolve();
        const upload = MockUpload.instances[0];
        await controller.pause();
        upload.start.mockClear();
        buttons.resume.click();

        expect(upload.start).toHaveBeenCalledOnce();
    });

    it("runs cancel and reset command attributes", async () => {
        const { root, fileInput, buttons } = renderUploadRoot();
        const controller = new Controller(root);
        selectFile(fileInput);
        await controller.start();

        buttons.cancel.click();
        await Promise.resolve();
        await Promise.resolve();
        expect(controller.state).toBe("cancelled");

        selectFile(fileInput);
        await controller.start();
        buttons.reset.click();
        await Promise.resolve();
        await Promise.resolve();
        expect(controller.state).toBe("idle");
    });

    it("ignores actions that do not match the current state", async () => {
        const { root } = renderUploadRoot();
        const controller = new Controller(root);
        const events = recordEvents(root, [
            "tus:pause",
            "tus:resume",
            "tus:cancel",
        ]);

        await controller.pause();
        controller.resume();
        await controller.cancel();

        expect(events).toHaveLength(0);
        expect(controller.state).toBe("idle");
    });

    it("removes bound action listeners when destroyed", () => {
        const { root, fileInput, buttons } = renderUploadRoot();
        const controller = new Controller(root);
        selectFile(fileInput);

        controller.destroy();
        buttons.start.click();

        expect(MockUpload.instances).toHaveLength(0);
    });
});

function renderUploadRoot({
    rootAttributes = "",
}: {
    rootAttributes?: string;
} = {}): {
    root: HTMLFormElement;
    fileInput: HTMLInputElement;
    buttons: Record<
        "start" | "pause" | "resume" | "cancel" | "reset",
        HTMLButtonElement
    >;
} {
    document.body.innerHTML = `
        <form tus-upload tus-endpoint="/files/" ${rootAttributes}>
            <input type="file" tus-file>
            <button type="button" tus-start>Start</button>
            <button type="button" tus-pause>Pause</button>
            <button type="button" tus-resume>Resume</button>
            <button type="button" tus-cancel>Cancel</button>
            <button type="button" tus-reset>Reset</button>
        </form>
    `;

    const root = document.querySelector<HTMLFormElement>("[tus-upload]");
    const fileInput = document.querySelector<HTMLInputElement>("[tus-file]");

    if (!root || !fileInput) {
        throw new Error("test fixture failed to render");
    }

    return {
        root,
        fileInput,
        buttons: {
            start: root.querySelector<HTMLButtonElement>("[tus-start]")!,
            pause: root.querySelector<HTMLButtonElement>("[tus-pause]")!,
            resume: root.querySelector<HTMLButtonElement>("[tus-resume]")!,
            cancel: root.querySelector<HTMLButtonElement>("[tus-cancel]")!,
            reset: root.querySelector<HTMLButtonElement>("[tus-reset]")!,
        },
    };
}

function selectFile(fileInput: HTMLInputElement): File {
    const file = new File(["hello"], "hello.txt", { type: "text/plain" });

    Object.defineProperty(fileInput, "files", {
        configurable: true,
        value: [file],
    });
    fileInput.dispatchEvent(new Event("change", { bubbles: true }));

    return file;
}

function recordEvents(root: Element, names: EventName[]): RecordedEvent[] {
    const events: RecordedEvent[] = [];

    for (const name of names) {
        root.addEventListener(name, (event) => {
            events.push({
                name,
                detail: (event as CustomEvent<EventDetail>).detail,
            });
        });
    }

    return events;
}

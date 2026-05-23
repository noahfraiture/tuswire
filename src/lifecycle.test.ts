import { describe, expect, it } from "vitest";
import { bindUpload, scan, start, unbindUpload } from "./lifecycle";

describe("lifecycle binding", () => {
    it("scans a matching root element directly", () => {
        const root = document.createElement("form");
        root.setAttribute("tus-upload", "");
        root.setAttribute("tus-endpoint", "/files/");
        root.innerHTML = '<input type="file" tus-file>';

        expect(scan(root).map((controller) => controller.root)).toEqual([root]);
    });

    it("binds each upload root once", () => {
        document.body.innerHTML = `
            <form tus-upload tus-endpoint="/files/">
                <input type="file" tus-file>
            </form>
        `;

        const root = document.querySelector("[tus-upload]")!;

        expect(scan()).toEqual([bindUpload(root)]);
    });

    it("unbinds a controller so the root can be rebound", () => {
        document.body.innerHTML = `
            <form tus-upload tus-endpoint="/files/">
                <input type="file" tus-file>
            </form>
        `;
        const root = document.querySelector("[tus-upload]")!;
        const first = bindUpload(root);

        unbindUpload(root);

        expect(bindUpload(root)).not.toBe(first);
    });

    it("does nothing when unbinding a root that is not bound", () => {
        const root = document.createElement("form");

        expect(() => unbindUpload(root)).not.toThrow();
    });

    it("observes upload roots added after startup", async () => {
        document.body.innerHTML = "<main></main>";
        const observer = start(document);
        const main = document.querySelector("main")!;

        main.insertAdjacentHTML(
            "beforeend",
            `
                <form tus-upload tus-endpoint="/files/">
                    <input type="file" tus-file>
                </form>
            `,
        );
        await Promise.resolve();

        const root = document.querySelector("[tus-upload]")!;
        expect(bindUpload(root).root).toBe(root);
        observer.disconnect();
    });

    it("unbinds upload roots removed after startup", async () => {
        document.body.innerHTML = `
            <main>
                <form tus-upload tus-endpoint="/files/">
                    <input type="file" tus-file>
                </form>
            </main>
        `;
        const root = document.querySelector("[tus-upload]")!;
        const observer = start(document);
        const bound = bindUpload(root);

        root.remove();
        await Promise.resolve();

        expect(bindUpload(root)).not.toBe(bound);
        observer.disconnect();
    });

    it("unbinds nested upload roots when their container is removed", async () => {
        document.body.innerHTML = `
            <section>
                <form tus-upload tus-endpoint="/files/">
                    <input type="file" tus-file>
                </form>
            </section>
        `;
        const container = document.querySelector("section")!;
        const root = document.querySelector("[tus-upload]")!;
        const observer = start(document);
        const bound = bindUpload(root);

        container.remove();
        await Promise.resolve();

        expect(bindUpload(root)).not.toBe(bound);
        observer.disconnect();
    });


    it("refreshes bindings when an upload root changes", async () => {
        document.body.innerHTML = `
            <form tus-upload tus-endpoint="/files/">
                <input type="file" tus-file>
            </form>
        `;
        const root = document.querySelector("[tus-upload]")!;
        const observer = start(root);
        const controller = bindUpload(root);

        root.insertAdjacentHTML(
            "beforeend",
            '<button type="button" tus-start>Start</button>',
        );
        await Promise.resolve();

        expect(controller.actions.map((binding) => binding.action)).toEqual([
            "start",
        ]);
        observer.disconnect();
    });

    it("ignores non-element mutation nodes", async () => {
        const fragment = document.createDocumentFragment();
        const observer = start(fragment);

        fragment.append(document.createTextNode("hello"));
        await Promise.resolve();
        fragment.textContent = "";
        await Promise.resolve();

        observer.disconnect();
    });

    it("rejects startup roots that are not DOM nodes", () => {
        const root = {
            querySelectorAll: () => [],
        } as unknown as ParentNode;

        expect(() => start(root)).toThrow("start root must be a DOM node");
    });
});

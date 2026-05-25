import { describe, expect, it, vi } from "vitest";
import { cancel, pause, reset, resume, start } from "./commands";
import { bindUpload } from "./lifecycle";

describe("command API", () => {
    it("starts the upload controller nearest to an element", async () => {
        const { root, button } = renderRoot();
        const controller = bindUpload(root);
        const startSpy = vi.spyOn(controller, "start").mockResolvedValue();

        await start(button);

        expect(startSpy).toHaveBeenCalledOnce();
    });

    it("resolves commands from event targets", async () => {
        const { root, button } = renderRoot();
        const controller = bindUpload(root);
        vi.spyOn(controller, "pause").mockResolvedValue();
        vi.spyOn(controller, "cancel").mockResolvedValue();
        vi.spyOn(controller, "reset").mockResolvedValue();
        const resumeSpy = vi.spyOn(controller, "resume").mockReturnValue();
        const event = new Event("click");
        button.dispatchEvent(event);

        await pause(event);
        await resume(event);
        await cancel(event);
        await reset(event);

        expect(controller.pause).toHaveBeenCalledOnce();
        expect(resumeSpy).toHaveBeenCalledOnce();
        expect(controller.cancel).toHaveBeenCalledOnce();
        expect(controller.reset).toHaveBeenCalledOnce();
    });

    it("prefers event currentTarget over target", async () => {
        const { root, button } = renderRoot();
        const controller = bindUpload(root);
        const startSpy = vi.spyOn(controller, "start").mockResolvedValue();
        const event = new Event("click");
        Object.defineProperties(event, {
            currentTarget: { value: button },
            target: { value: document.createElement("button") },
        });

        await start(event);

        expect(startSpy).toHaveBeenCalledOnce();
    });

    it("resolves text-node event targets to their parent element", async () => {
        const { root, button } = renderRoot();
        const controller = bindUpload(root);
        const startSpy = vi.spyOn(controller, "start").mockResolvedValue();
        const text = document.createTextNode("Upload");
        const event = new Event("click");
        button.append(text);
        Object.defineProperty(event, "target", { value: text });

        await start(event);

        expect(startSpy).toHaveBeenCalledOnce();
    });

    it("rejects events without an element target", async () => {
        expect(() => start(new Event("click"))).toThrow(
            "event must target an element",
        );
    });

    it("rejects targets outside an upload root", async () => {
        expect(() => start(document.createElement("button"))).toThrow(
            "must be inside [tus-upload]",
        );
    });
});

function renderRoot(): {
    root: HTMLFormElement;
    button: HTMLButtonElement;
} {
    document.body.innerHTML = `
        <form tus-upload tus-endpoint="/files/">
            <input type="file" tus-file>
            <button type="button">Upload</button>
        </form>
    `;

    return {
        root: document.querySelector<HTMLFormElement>("[tus-upload]")!,
        button: document.querySelector<HTMLButtonElement>("button")!,
    };
}

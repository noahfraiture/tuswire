import { describe, expect, it } from "vitest";
import { findActionBindings, findFileInput } from "./bindings";

describe("findFileInput", () => {
    it("returns the file input owned by the upload root", () => {
        document.body.innerHTML = `
            <form tus-upload>
                <input type="file" tus-file>
                <div tus-upload>
                    <input type="file" tus-file>
                </div>
            </form>
        `;

        const root = document.querySelector("[tus-upload]")!;

        expect(findFileInput(root)).toBe(root.querySelector("[tus-file]"));
    });

    it("rejects non-file inputs", () => {
        document.body.innerHTML = `
            <form tus-upload>
                <input type="text" tus-file>
            </form>
        `;

        expect(() => findFileInput(document.querySelector("[tus-upload]")!))
            .toThrow('[tus-file] must be used on <input type="file">');
    });

    it("requires exactly one owned file input", () => {
        document.body.innerHTML = "<form tus-upload></form>";

        expect(() => findFileInput(document.querySelector("[tus-upload]")!))
            .toThrow("requires one [tus-file] input");

        document.body.innerHTML = `
            <form tus-upload>
                <input type="file" tus-file>
                <input type="file" tus-file>
            </form>
        `;

        expect(() => findFileInput(document.querySelector("[tus-upload]")!))
            .toThrow("only supports one [tus-file] input");
    });
});

describe("findActionBindings", () => {
    it("maps each command attribute to one action binding", () => {
        document.body.innerHTML = `
            <form tus-upload>
                <button tus-start>Start</button>
                <button tus-pause>Pause</button>
                <button tus-resume>Resume</button>
                <button tus-cancel>Cancel</button>
                <button tus-reset>Reset</button>
            </form>
        `;

        const root = document.querySelector("[tus-upload]")!;

        expect(findActionBindings(root).map((binding) => binding.action)).toEqual(
            ["start", "pause", "resume", "cancel", "reset"],
        );
    });

    it("accepts links and button-like inputs as action elements", () => {
        document.body.innerHTML = `
            <form tus-upload>
                <a href="/upload" tus-start>Start</a>
                <input type="button" tus-pause>
                <input type="submit" tus-resume>
                <input type="reset" tus-cancel>
                <input type="image" tus-reset>
            </form>
        `;

        expect(findActionBindings(document.querySelector("[tus-upload]")!))
            .toHaveLength(5);
    });

    it("rejects old tus-action attributes", () => {
        document.body.innerHTML = `
            <form tus-upload>
                <button tus-action="start">Start</button>
            </form>
        `;

        expect(() => findActionBindings(document.querySelector("[tus-upload]")!))
            .toThrow("[tus-action] is no longer supported");
    });

    it("rejects a root-level tus-resume action when constructing a controller", async () => {
        const { Controller } = await import("./controller");
        document.body.innerHTML = `
            <form tus-upload tus-endpoint="/files/" tus-resume>
                <input type="file" tus-file>
            </form>
        `;

        expect(() => new Controller(document.querySelector("[tus-upload]")!))
            .toThrow("[tus-upload] uses [tus-resume-previous]");
    });

    it("rejects action elements with multiple command attributes", () => {
        document.body.innerHTML = `
            <form tus-upload>
                <button tus-start tus-pause>Start or pause</button>
            </form>
        `;

        expect(() => findActionBindings(document.querySelector("[tus-upload]")!))
            .toThrow("exactly one command attribute");
    });

    it("rejects command attributes on non-activatable elements", () => {
        document.body.innerHTML = `
            <form tus-upload>
                <a tus-start>Start</a>
            </form>
        `;

        expect(() => findActionBindings(document.querySelector("[tus-upload]")!))
            .toThrow("[tus-start] must be used on an activatable element");

        document.body.innerHTML = `
            <form tus-upload>
                <div tus-reset>Reset</div>
            </form>
        `;

        expect(() => findActionBindings(document.querySelector("[tus-upload]")!))
            .toThrow("[tus-reset] must be used on an activatable element");
    });
});

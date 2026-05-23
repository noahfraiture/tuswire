import { describe, expect, it, vi } from "vitest";
import { installGlobalBrowserBundle } from "./global-autostart";
import type * as Tuswire from "./index";

type TuswireApi = typeof Tuswire;

describe("global browser bundle startup", () => {
    it("exposes the tuswire API and watches immediately after parsing", () => {
        const api = fakeTuswireApi();
        const targetDocument = documentForReadyState("interactive");
        const targetWindow = browserWindowForDocument(targetDocument);

        installGlobalBrowserBundle(targetWindow, api);

        expect(targetWindow.tuswire).toBe(api);
        expect(api.watch).toHaveBeenCalledOnce();
        expect(api.watch).toHaveBeenCalledWith(targetDocument);
    });

    it("waits for DOMContentLoaded while the document is still loading", () => {
        const api = fakeTuswireApi();
        const targetDocument = documentForReadyState("loading");
        const targetWindow = browserWindowForDocument(targetDocument);

        installGlobalBrowserBundle(targetWindow, api);

        expect(targetWindow.tuswire).toBe(api);
        expect(api.watch).not.toHaveBeenCalled();

        targetDocument.dispatchEvent(new Event("DOMContentLoaded"));
        targetDocument.dispatchEvent(new Event("DOMContentLoaded"));

        expect(api.watch).toHaveBeenCalledOnce();
        expect(api.watch).toHaveBeenCalledWith(targetDocument);
    });
});

function fakeTuswireApi(): TuswireApi {
    return {
        watch: vi.fn(),
    } as unknown as TuswireApi;
}

function documentForReadyState(readyState: DocumentReadyState): Document {
    const targetDocument = new EventTarget() as Document;

    Object.defineProperty(targetDocument, "readyState", {
        configurable: true,
        value: readyState,
    });

    return targetDocument;
}

function browserWindowForDocument(
    targetDocument: Document,
): Parameters<typeof installGlobalBrowserBundle>[0] {
    return { document: targetDocument };
}

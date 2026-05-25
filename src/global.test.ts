import { describe, expect, it, vi } from "vitest";

const { installGlobalBrowserBundle } = vi.hoisted(() => ({
    installGlobalBrowserBundle: vi.fn(),
}));

vi.mock("./global-autostart", () => ({
    installGlobalBrowserBundle,
}));

vi.mock("tus-js-client", () => ({
    Upload: class MockUpload {},
}));

describe("global browser entry", () => {
    it("installs the browser global when imported", async () => {
        installGlobalBrowserBundle.mockClear();

        const api = await import("./global");

        expect(installGlobalBrowserBundle).toHaveBeenCalledOnce();
        const [targetWindow, targetApi] = installGlobalBrowserBundle.mock
            .calls[0];
        expect(targetWindow).toBe(window);
        expect(targetApi).toEqual(
            expect.objectContaining({
                bindUpload: expect.any(Function),
                start: expect.any(Function),
                watch: expect.any(Function),
            }),
        );
        expect(api.watch).toEqual(expect.any(Function));
    });
});

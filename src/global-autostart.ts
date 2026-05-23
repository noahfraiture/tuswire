import type * as Tuswire from "./index";

type TuswireApi = typeof Tuswire;

type TuswireWindow = Pick<Window, "document"> & {
    tuswire?: TuswireApi;
};

export function installGlobalBrowserBundle(
    window: TuswireWindow,
    tuswire: TuswireApi,
): void {
    window.tuswire = tuswire;

    const watchDocument = () => {
        tuswire.watch(window.document);
    };

    if (window.document.readyState === "loading") {
        window.document.addEventListener("DOMContentLoaded", watchDocument, {
            once: true,
        });
        return;
    }

    watchDocument();
}

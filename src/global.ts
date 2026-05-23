import * as tuswire from "./index";
import { installGlobalBrowserBundle } from "./global-autostart";

declare global {
    interface Window {
        tuswire: typeof tuswire;
    }
}

installGlobalBrowserBundle(window, tuswire);

export * from "./index";

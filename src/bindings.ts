import type { ActionBinding, TusAction } from "./types";

const actions = new Set<TusAction>([
    "start",
    "pause",
    "resume",
    "cancel",
    "reset",
]);

export function findFileInput(root: Element): HTMLInputElement {
    const elements = Array.from(root.querySelectorAll("[tus-file]")).filter(
        (element) => isOwnedByRoot(root, element),
    );

    if (elements.length === 0) {
        throw new Error("[tus-upload] requires one [tus-file] input");
    }

    if (elements.length > 1) {
        throw new Error("[tus-upload] only supports one [tus-file] input");
    }

    const element = elements[0];

    if (!(element instanceof HTMLInputElement) || element.type !== "file") {
        throw new Error("[tus-file] must be used on <input type=\"file\">");
    }

    return element;
}

export function findActionBindings(root: Element): ActionBinding[] {
    const elements = Array.from(root.querySelectorAll("[tus-action]")).filter(
        (element) => isOwnedByRoot(root, element),
    );

    return elements.map((element) => {
        const action = readAction(element);

        if (!isActivatableElement(element)) {
            throw new Error(
                `[tus-action="${action}"] must be used on an activatable element`,
            );
        }

        return {
            action,
            element,
        };
    });
}

function isOwnedByRoot(root: Element, element: Element): boolean {
    return element.closest("[tus-upload]") === root;
}

function readAction(element: Element): TusAction {
    const value = element.getAttribute("tus-action");

    if (!value || !actions.has(value as TusAction)) {
        throw new Error(
            '[tus-action] must be one of "start", "pause", "resume", "cancel", or "reset"',
        );
    }

    return value as TusAction;
}

function isActivatableElement(element: Element): element is HTMLElement {
    if (element instanceof HTMLButtonElement) {
        return true;
    }

    if (element instanceof HTMLAnchorElement) {
        return element.hasAttribute("href");
    }

    if (element instanceof HTMLInputElement) {
        return ["button", "submit", "reset", "image"].includes(element.type);
    }

    return false;
}

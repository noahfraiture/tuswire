import type { Action, ActionBinding } from "./types";

const actionAttributes: Array<{ action: Action; attribute: string }> = [
    { action: "start", attribute: "tus-start" },
    { action: "pause", attribute: "tus-pause" },
    { action: "resume", attribute: "tus-resume" },
    { action: "cancel", attribute: "tus-cancel" },
    { action: "reset", attribute: "tus-reset" },
];

const actionSelector = actionAttributes
    .map(({ attribute }) => `[${attribute}]`)
    .join(", ");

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
        throw new Error('[tus-file] must be used on <input type="file">');
    }

    return element;
}

export function findActionBindings(root: Element): ActionBinding[] {
    const oldActionElements = Array.from(
        root.querySelectorAll("[tus-action]"),
    ).filter((element) => isOwnedByRoot(root, element));

    if (oldActionElements.length > 0) {
        throw new Error(
            "[tus-action] is no longer supported; use [tus-start], [tus-pause], [tus-resume], [tus-cancel], or [tus-reset]",
        );
    }

    const elements = Array.from(root.querySelectorAll(actionSelector)).filter(
        (element) => isOwnedByRoot(root, element),
    );

    return elements.map((element) => {
        const action = readAction(element);

        if (!isActivableElement(element)) {
            throw new Error(
                `[${getActionAttribute(action)}] must be used on an activatable element`,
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

function readAction(element: Element): Action {
    const matches = actionAttributes.filter(({ attribute }) =>
        element.hasAttribute(attribute),
    );

    if (matches.length !== 1) {
        throw new Error(
            "Action elements must have exactly one command attribute: [tus-start], [tus-pause], [tus-resume], [tus-cancel], or [tus-reset]",
        );
    }

    return matches[0].action;
}

function getActionAttribute(action: Action): string {
    return (
        actionAttributes.find((item) => item.action === action)?.attribute ?? ""
    );
}

function isActivableElement(element: Element): element is HTMLElement {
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

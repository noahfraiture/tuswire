import { Controller } from "./controller";

const controllers = new WeakMap<Element, Controller>();

export function scan(root: ParentNode = document): Controller[] {
    const roots =
        root instanceof Element && root.matches("[tus-upload]")
            ? [root, ...Array.from(root.querySelectorAll("[tus-upload]"))]
            : Array.from(root.querySelectorAll("[tus-upload]"));

    return roots.map((element) => bindUpload(element));
}

export function bindUpload(root: Element): Controller {
    const existing = controllers.get(root);

    if (existing) {
        return existing;
    }

    const controller = new Controller(root);
    controllers.set(root, controller);

    return controller;
}

export function unbindUpload(root: Element): void {
    const controller = controllers.get(root);

    if (!controller) {
        return;
    }

    controller.destroy();
    controllers.delete(root);
}

export function start(root: ParentNode = document): MutationObserver {
    scan(root);

    const observer = new MutationObserver((mutations) => {
        for (const mutation of mutations) {
            mutation.addedNodes.forEach((node) => {
                if (!(node instanceof Element)) {
                    return;
                }

                if (node.matches("[tus-upload]")) {
                    bindUpload(node);
                }

                scan(node);
            });

            mutation.removedNodes.forEach((node) => {
                if (!(node instanceof Element)) {
                    return;
                }

                if (node.matches("[tus-upload]")) {
                    unbindUpload(node);
                }

                node.querySelectorAll("[tus-upload]").forEach(unbindUpload);
            });

            refreshUploadForMutation(mutation);
        }
    });

    const target = root instanceof Document ? root.documentElement : root;

    if (!(target instanceof Node)) {
        throw new Error("start root must be a DOM node");
    }

    observer.observe(target, {
        childList: true,
        subtree: true,
    });

    return observer;
}

function refreshUploadForMutation(mutation: MutationRecord): void {
    if (!(mutation.target instanceof Element)) {
        return;
    }

    const root = mutation.target.closest("[tus-upload]");

    if (!root) {
        return;
    }

    bindUpload(root).refreshBindings();
}

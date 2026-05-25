import { bindUpload } from "./lifecycle";

/**
 * Target accepted by JavaScript command helpers.
 *
 * Passing an event is useful from framework handlers because tuswire resolves
 * the nearest `[tus-upload]` root from the event target.
 */
export type CommandTarget = Element | Event;

/**
 * Start the upload controlled by the nearest `[tus-upload]` root.
 *
 * The target must be inside an upload root and a file must already be selected.
 */
export function start(target: CommandTarget): Promise<void> {
    return controllerFor(target).start();
}

/**
 * Pause the active upload controlled by the nearest `[tus-upload]` root.
 *
 * This aborts the active request without terminating the upload resource.
 */
export function pause(target: CommandTarget): Promise<void> {
    return controllerFor(target).pause();
}

/**
 * Resume a paused upload controlled by the nearest `[tus-upload]` root.
 */
export async function resume(target: CommandTarget): Promise<void> {
    controllerFor(target).resume();
}

/**
 * Cancel the active upload controlled by the nearest `[tus-upload]` root.
 *
 * This requests upload termination through tus-js-client.
 */
export function cancel(target: CommandTarget): Promise<void> {
    return controllerFor(target).cancel();
}

/**
 * Reset the controller nearest to the target back to its idle state.
 */
export function reset(target: CommandTarget): Promise<void> {
    return controllerFor(target).reset();
}

function controllerFor(target: CommandTarget) {
    const element = target instanceof Event ? elementFromEvent(target) : target;
    const root = element.closest("[tus-upload]");

    if (!root) {
        throw new Error("tuswire command target must be inside [tus-upload]");
    }

    return bindUpload(root);
}

function elementFromEvent(event: Event): Element {
    if (event.currentTarget instanceof Element) {
        return event.currentTarget;
    }

    if (event.target instanceof Element) {
        return event.target;
    }

    if (event.target instanceof Node && event.target.parentElement) {
        return event.target.parentElement;
    }

    throw new Error("tuswire command event must target an element");
}

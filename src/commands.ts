import { bindUpload } from "./lifecycle";

export type CommandTarget = Element | Event;

export function start(target: CommandTarget): Promise<void> {
    return controllerFor(target).start();
}

export function pause(target: CommandTarget): Promise<void> {
    return controllerFor(target).pause();
}

export async function resume(target: CommandTarget): Promise<void> {
    controllerFor(target).resume();
}

export function cancel(target: CommandTarget): Promise<void> {
    return controllerFor(target).cancel();
}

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

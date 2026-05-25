import type { Upload } from "tus-js-client";

/**
 * Coarse controller state exposed on tuswire event details.
 */
export type UploadState =
    | "idle"
    | "selected"
    | "uploading"
    | "paused"
    | "complete"
    | "error"
    | "cancelled";

/**
 * Upload command names supported by declarative action attributes and the
 * JavaScript command API.
 */
export type Action = "start" | "pause" | "resume" | "cancel" | "reset";

/**
 * Native DOM event names emitted from a `[tus-upload]` root.
 */
export type EventName =
    | "tus:selected"
    | "tus:start"
    | "tus:pause"
    | "tus:resume"
    | "tus:complete"
    | "tus:error"
    | "tus:cancel"
    | "tus:reset";

/**
 * One activatable DOM element bound to an upload command.
 */
export type ActionBinding = {
    action: Action;
    element: HTMLElement;
};

/**
 * Detail payload carried by tuswire `CustomEvent`s.
 */
export type EventDetail = {
    /** Current controller state after the event transition. */
    state: UploadState;
    /** Selected file, if any. */
    file: File | null;
    /** Active tus-js-client upload instance, if any. */
    upload: Upload | null;
    /** Current upload URL once tus-js-client makes it available. */
    uploadUrl: string | null;
    /** Error associated with a `tus:error` event, otherwise null. */
    error: Error | null;
    /** Reserved for future user-facing event messages. */
    message?: string;
};

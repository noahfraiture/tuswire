import type { Upload } from "tus-js-client";

export type UploadState =
    | "idle"
    | "selected"
    | "uploading"
    | "paused"
    | "complete"
    | "error"
    | "cancelled";

export type Action = "start" | "pause" | "resume" | "cancel" | "reset";

export type EventName =
    | "tus:selected"
    | "tus:start"
    | "tus:pause"
    | "tus:resume"
    | "tus:complete"
    | "tus:error"
    | "tus:cancel"
    | "tus:reset";

export type ActionBinding = {
    action: Action;
    element: HTMLElement;
};

export type EventDetail = {
    state: UploadState;
    file: File | null;
    upload: Upload | null;
    uploadUrl: string | null;
    error: Error | null;
    message?: string;
};

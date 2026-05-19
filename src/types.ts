export type UploadState =
    | "idle"
    | "selected"
    | "uploading"
    | "paused"
    | "complete"
    | "error"
    | "cancelled";

export type TusAction = "start" | "pause" | "resume" | "cancel" | "reset";

export type ActionBinding = {
    action: TusAction;
    element: HTMLElement;
};

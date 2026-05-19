import type { Upload } from "tus-js-client";
import {
    parseChunkSize,
    parseJsonAttribute,
    readRequiredAttribute,
} from "./attributes";
import { findActionBindings, findFileInput } from "./bindings";
import type {
    ActionBinding,
    TusEventDetail,
    TusEventName,
    UploadState,
} from "./types";

export class Controller {
    root: Element;
    endpoint: string;
    chunkSize?: number;
    auto: boolean;
    resumePrevious: boolean;
    metadata?: Record<string, string>;
    headers?: Record<string, string>;
    fileInput: HTMLInputElement;
    actions: ActionBinding[];

    state: UploadState = "idle";
    file: File | null = null;
    upload: Upload | null = null;
    uploadUrl: string | null = null;
    error: Error | null = null;

    constructor(root: Element) {
        this.root = root;

        this.endpoint = readRequiredAttribute(root, "tus-endpoint");
        this.chunkSize = parseChunkSize(root.getAttribute("tus-chunk-size"));
        this.auto = root.hasAttribute("tus-auto");
        this.resumePrevious = root.hasAttribute("tus-resume");
        this.metadata = parseJsonAttribute(root, "tus-metadata");
        this.headers = parseJsonAttribute(root, "tus-headers");

        this.fileInput = findFileInput(root);
        this.actions = findActionBindings(root);
    }

    refreshBindings(): void {
        this.fileInput = findFileInput(this.root);
        this.actions = findActionBindings(this.root);
    }

    start(): void {}
    resume(): void {}
    stop(): void {}
    destroy(): void {
        this.actions = [];
    }

    private emit(
        name: TusEventName,
        detail: Partial<TusEventDetail> = {},
    ): void {
        this.root.dispatchEvent(
            new CustomEvent(name, {
                bubbles: true,
                detail: {
                    state: this.state,
                    file: this.file,
                    upload: this.upload,
                    uploadUrl: this.uploadUrl,
                    error: this.error,
                    ...detail,
                },
            }),
        );
    }
}

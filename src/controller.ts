import type { Upload } from "tus-js-client";
import {
    parseChunkSize,
    parseJsonAttribute,
    readRequiredAttribute,
} from "./attributes";
import { findActionBindings, findFileInput } from "./bindings";
import type {
    ActionBinding,
    EventDetail,
    EventName,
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
    private cleanup: Array<() => void> = [];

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
        this.bindFileInput();
    }

    refreshBindings(): void {
        this.removeBindings();
        this.fileInput = findFileInput(this.root);
        this.actions = findActionBindings(this.root);
        this.bindFileInput();
    }

    start(): void {}
    resume(): void {}
    stop(): void {}
    destroy(): void {
        this.removeBindings();
        this.actions = [];
    }

    private bindFileInput(): void {
        const fileInput = this.fileInput;
        const onChange = () => {
            this.selectFile();
        };

        fileInput.addEventListener("change", onChange);
        this.cleanup.push(() => {
            fileInput.removeEventListener("change", onChange);
        });
    }

    private selectFile(): void {
        const file = this.fileInput.files?.[0] ?? null;

        this.file = file;
        this.error = null;
        this.state = file ? "selected" : "idle";

        this.emit("tus:selected");

        if (file && this.auto) {
            this.start();
        }
    }

    private removeBindings(): void {
        this.cleanup.forEach((cleanup) => cleanup());
        this.cleanup = [];
    }

    private emit(name: EventName, detail: Partial<EventDetail> = {}): void {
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

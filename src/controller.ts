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
        this.resumePrevious = root.hasAttribute("tus-resume-previous");
        this.metadata = parseJsonAttribute(root, "tus-metadata");
        this.headers = parseJsonAttribute(root, "tus-headers");

        if (root.hasAttribute("tus-resume")) {
            throw new Error(
                "[tus-upload] uses [tus-resume-previous] to restore previous uploads; [tus-resume] is an action attribute for activatable elements",
            );
        }

        this.fileInput = findFileInput(root);
        this.actions = findActionBindings(root);
        this.bindFileInput();
        this.bindActions();
    }

    refreshBindings(): void {
        this.removeBindings();
        this.fileInput = findFileInput(this.root);
        this.actions = findActionBindings(this.root);
        this.bindFileInput();
        this.bindActions();
    }

    start(): void {
        this.emit("tus:start");
    }

    pause(): void {
        this.emit("tus:pause");
    }

    resume(): void {
        this.emit("tus:resume");
    }

    cancel(): void {
        this.emit("tus:cancel");
    }

    reset(): void {
        this.emit("tus:reset");
    }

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

    private bindActions(): void {
        for (const binding of this.actions) {
            const onActivate = (event: Event) => {
                event.preventDefault();
                this.runAction(binding.action);
            };

            binding.element.addEventListener("click", onActivate);
            this.cleanup.push(() => {
                binding.element.removeEventListener("click", onActivate);
            });
        }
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

    private runAction(action: ActionBinding["action"]): void {
        switch (action) {
            case "start":
                this.start();
                break;
            case "pause":
                this.pause();
                break;
            case "resume":
                this.resume();
                break;
            case "cancel":
                this.cancel();
                break;
            case "reset":
                this.reset();
                break;
        }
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

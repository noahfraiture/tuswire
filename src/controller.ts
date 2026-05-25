import { Upload } from "tus-js-client";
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

type TusUploadOptions = ConstructorParameters<typeof Upload>[1];

/**
 * Controller for one `[tus-upload]` root element.
 *
 * Most applications should use `bindUpload`, `watch`, or declarative action
 * attributes instead of constructing this class directly.
 */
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

    /** Current coarse upload state. */
    state: UploadState = "idle";
    /** Currently selected file, if any. */
    file: File | null = null;
    /** Active tus-js-client upload instance, if any. */
    upload: Upload | null = null;
    /** Upload URL reported by tus-js-client, if available. */
    uploadUrl: string | null = null;
    /** Last upload error, if any. */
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

    /**
     * Re-read file and action bindings from the root element.
     *
     * This is called by `watch()` when the upload root's children change.
     */
    refreshBindings(): void {
        this.removeBindings();
        this.fileInput = findFileInput(this.root);
        this.actions = findActionBindings(this.root);
        this.bindFileInput();
        this.bindActions();
    }

    /**
     * Start uploading the selected file.
     */
    async start(): Promise<void> {
        const file = this.file;

        if (!file) {
            this.fail(
                new Error("[tus-upload] cannot start without a selected file"),
            );
            return;
        }

        this.error = null;

        let upload!: Upload;
        const options: TusUploadOptions = {
            endpoint: this.endpoint,
            onUploadUrlAvailable: () => {
                if (this.upload === upload) {
                    this.uploadUrl = upload.url;
                }
            },
            onSuccess: () => {
                this.completeUpload(upload);
            },
            onError: (error) => {
                this.failUpload(upload, error);
            },
        };

        if (this.chunkSize !== undefined) {
            options.chunkSize = this.chunkSize;
        }

        if (this.metadata !== undefined) {
            options.metadata = this.metadata;
        }

        if (this.headers !== undefined) {
            options.headers = this.headers;
        }

        upload = new Upload(file, options);
        this.upload = upload;
        this.uploadUrl = upload.url;

        try {
            if (this.resumePrevious) {
                const previousUploads = await upload.findPreviousUploads();
                const previousUpload = previousUploads[0];

                if (previousUpload) {
                    upload.resumeFromPreviousUpload(previousUpload);
                    this.uploadUrl = upload.url ?? previousUpload.uploadUrl;
                }
            }
        } catch (error) {
            this.failUpload(upload, error);
            return;
        }

        if (this.upload !== upload) {
            return;
        }

        this.state = "uploading";
        try {
            upload.start();
        } catch (error) {
            this.failUpload(upload, error);
            return;
        }

        this.emit("tus:start");
    }

    /**
     * Pause the active upload without terminating the upload resource.
     */
    async pause(): Promise<void> {
        const upload = this.upload;

        if (!upload || this.state !== "uploading") {
            return;
        }

        try {
            await upload.abort(false);
        } catch (error) {
            this.failUpload(upload, error);
            return;
        }

        if (this.upload !== upload) {
            return;
        }

        this.state = "paused";
        this.emit("tus:pause");
    }

    /**
     * Resume a paused upload.
     */
    resume(): void {
        const upload = this.upload;

        if (!upload || this.state !== "paused") {
            return;
        }

        this.error = null;
        this.state = "uploading";
        try {
            upload.start();
        } catch (error) {
            this.failUpload(upload, error);
            return;
        }

        this.emit("tus:resume");
    }

    /**
     * Cancel the active upload and request upload termination.
     */
    async cancel(): Promise<void> {
        const upload = this.upload;

        if (!upload) {
            return;
        }

        try {
            await upload.abort(true);
        } catch (error) {
            this.failUpload(upload, error);
            return;
        }

        if (this.upload !== upload) {
            return;
        }

        this.upload = null;
        this.uploadUrl = null;
        this.error = null;
        this.state = "cancelled";
        this.emit("tus:cancel");
    }

    /**
     * Abort any active request and reset the controller to idle.
     */
    async reset(): Promise<void> {
        const upload = this.upload;

        if (upload) {
            try {
                await upload.abort(false);
            } catch (error) {
                this.failUpload(upload, error);
                return;
            }
        }

        this.fileInput.value = "";
        this.file = null;
        this.upload = null;
        this.uploadUrl = null;
        this.error = null;
        this.state = "idle";
        this.emit("tus:reset");
    }

    /**
     * Remove DOM event listeners owned by this controller.
     */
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
        this.upload = null;
        this.uploadUrl = null;
        this.error = null;
        this.state = file ? "selected" : "idle";

        this.emit("tus:selected");

        if (file && this.auto) {
            void this.start();
        }
    }

    private removeBindings(): void {
        this.cleanup.forEach((cleanup) => cleanup());
        this.cleanup = [];
    }

    private runAction(action: ActionBinding["action"]): void {
        switch (action) {
            case "start":
                void this.start();
                break;
            case "pause":
                void this.pause();
                break;
            case "resume":
                this.resume();
                break;
            case "cancel":
                void this.cancel();
                break;
            case "reset":
                void this.reset();
                break;
        }
    }

    private completeUpload(upload: Upload): void {
        if (this.upload !== upload) {
            return;
        }

        this.uploadUrl = upload.url;
        this.error = null;
        this.state = "complete";
        this.emit("tus:complete");
    }

    private failUpload(upload: Upload, error: unknown): void {
        if (this.upload !== upload) {
            return;
        }

        this.uploadUrl = upload.url;
        this.fail(error);
    }

    private fail(error: unknown): void {
        const normalizedError =
            error instanceof Error ? error : new Error(String(error));

        this.error = normalizedError;
        this.state = "error";
        this.emit("tus:error", { error: normalizedError });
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

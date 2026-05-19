export function readRequiredAttribute(root: Element, name: string): string {
    const value = root.getAttribute(name);

    if (!value) {
        throw new Error(`[tus-upload] requires a ${name} attribute`);
    }

    return value;
}

export function parseJsonAttribute(
    root: Element,
    name: string,
): Record<string, string> | undefined {
    const value = root.getAttribute(name);

    if (!value) {
        return undefined;
    }

    let parsed: unknown;

    try {
        parsed = JSON.parse(value);
    } catch {
        throw new Error(`[tus-upload] ${name} must contain valid JSON`);
    }

    if (!isStringRecord(parsed)) {
        throw new Error(`[tus-upload] ${name} must be a JSON object of strings`);
    }

    return parsed;
}

export function parseChunkSize(value: string | null): number | undefined {
    if (!value) {
        return undefined;
    }

    const match = value
        .trim()
        .toLowerCase()
        .match(/^(\d+(?:\.\d+)?)\s*(b|kb|mb|gb)?$/);

    if (!match) {
        throw new Error(
            "[tus-upload] tus-chunk-size must be a number, or a value like 16kb, 16mb, or 1gb",
        );
    }

    const amount = Number(match[1]);
    const unit = match[2] ?? "b";
    const multipliers: Record<string, number> = {
        b: 1,
        kb: 1024,
        mb: 1024 ** 2,
        gb: 1024 ** 3,
    };

    return Math.floor(amount * multipliers[unit]);
}

function isStringRecord(value: unknown): value is Record<string, string> {
    if (!value || typeof value !== "object" || Array.isArray(value)) {
        return false;
    }

    return Object.values(value).every((item) => typeof item === "string");
}

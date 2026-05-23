import { describe, expect, it } from "vitest";
import {
    parseChunkSize,
    parseJsonAttribute,
    readRequiredAttribute,
} from "./attributes";

describe("readRequiredAttribute", () => {
    it("returns a present attribute value", () => {
        const element = document.createElement("form");
        element.setAttribute("tus-endpoint", "/files/");

        expect(readRequiredAttribute(element, "tus-endpoint")).toBe("/files/");
    });

    it("rejects missing required attributes", () => {
        expect(() =>
            readRequiredAttribute(document.createElement("form"), "tus-endpoint"),
        ).toThrow("[tus-upload] requires a tus-endpoint attribute");
    });
});

describe("parseJsonAttribute", () => {
    it("returns undefined when the attribute is absent", () => {
        expect(parseJsonAttribute(document.createElement("form"), "tus-metadata"))
            .toBeUndefined();
    });

    it("parses JSON string records", () => {
        const element = document.createElement("form");
        element.setAttribute("tus-metadata", '{"name":"avatar"}');

        expect(parseJsonAttribute(element, "tus-metadata")).toEqual({
            name: "avatar",
        });
    });

    it("rejects invalid JSON", () => {
        const element = document.createElement("form");
        element.setAttribute("tus-metadata", "{not json");

        expect(() => parseJsonAttribute(element, "tus-metadata")).toThrow(
            "must contain valid JSON",
        );
    });

    it("rejects JSON values that are not string records", () => {
        const element = document.createElement("form");
        element.setAttribute("tus-headers", '{"authorization":123}');

        expect(() => parseJsonAttribute(element, "tus-headers")).toThrow(
            "must be a JSON object of strings",
        );

        element.setAttribute("tus-headers", '["authorization"]');

        expect(() => parseJsonAttribute(element, "tus-headers")).toThrow(
            "must be a JSON object of strings",
        );
    });
});

describe("parseChunkSize", () => {
    it("returns undefined when no chunk size is provided", () => {
        expect(parseChunkSize(null)).toBeUndefined();
    });

    it("converts supported units to bytes", () => {
        expect(parseChunkSize("512")).toBe(512);
        expect(parseChunkSize("2kb")).toBe(2 * 1024);
        expect(parseChunkSize("1.5mb")).toBe(Math.floor(1.5 * 1024 ** 2));
        expect(parseChunkSize("1gb")).toBe(1024 ** 3);
    });

    it("rejects unsupported size formats", () => {
        expect(() => parseChunkSize("16tb")).toThrow(
            "tus-chunk-size must be a number",
        );
    });
});

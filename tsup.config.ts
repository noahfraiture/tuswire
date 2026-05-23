import { defineConfig } from "tsup";

export default defineConfig([
    {
        entry: ["src/index.ts", "src/browser.ts"],
        format: ["esm"],
        dts: true,
        sourcemap: true,
        clean: true,
        external: ["tus-js-client"],
        outDir: "dist",
        target: "es2020",
    },
    {
        entry: {
            tuswire: "src/global.ts",
        },
        format: ["iife"],
        globalName: "tuswire",
        platform: "browser",
        sourcemap: true,
        minify: true,
        noExternal: ["tus-js-client"],
        outDir: "dist",
        target: "es2020",
    },
]);

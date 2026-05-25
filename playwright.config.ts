import { defineConfig } from "@playwright/test";

export default defineConfig({
    testDir: "tests/integration",
    fullyParallel: false,
    workers: 1,
    use: { headless: true },
    projects: [
        {
            name: "chromium",
            use: { browserName: "chromium" },
        },
        {
            name: "firefox",
            use: { browserName: "firefox" },
        },
    ],
});

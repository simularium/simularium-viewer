import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { fileURLToPath } from "node:url";

const viewerSource = (path: string) =>
    fileURLToPath(
        new URL(`../../packages/viewer/src/${path}`, import.meta.url)
    );

export default defineConfig({
    // Relative asset paths, so the build also works when it is served from a
    // sub-path such as GitHub Pages.
    base: "./",
    plugins: [react()],
    define: {
        SIMULARIUM_USE_LOCAL_BACKEND: Boolean(
            process.env.SIMULARIUM_LOCAL_BACKEND || false
        ),
    },
    resolve: {
        dedupe: ["react", "react-dom"],
        // The test bed runs the viewer straight from its source, so changes to
        // the library show up without building it first. The stylesheet entry
        // must come before the package entry, which would otherwise match it.
        alias: [
            {
                find: "@aics/simularium-viewer/style/style.css",
                replacement: viewerSource("viewport/index.css"),
            },
            {
                find: "@aics/simularium-viewer",
                replacement: viewerSource("index.ts"),
            },
        ],
    },
    server: {
        open: true,
        port: 8080,
        fs: {
            allow: ["../.."],
        },
    },
});

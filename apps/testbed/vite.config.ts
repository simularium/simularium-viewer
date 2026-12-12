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
    // vole-core's volume loading worker loads other files itself, which the
    // default worker format ("iife") cannot do in a build.
    worker: { format: "es" },
    optimizeDeps: {
        // vole-core starts its worker with new URL("./VolumeLoadWorker",
        // import.meta.url). If Vite pre-bundles vole-core, the worker file is
        // not found at runtime, so vole-core is left out of pre-bundling.
        exclude: ["@aics/vole-core"],
        // Its CommonJS dependencies still have to be pre-bundled. See
        // https://vite.dev/config/dep-optimization-options#optimizedeps-exclude
        include: [
            "@aics/vole-core > tweakpane",
            "@aics/vole-core > geotiff",
            "@aics/vole-core > numcodecs",
            "@aics/vole-core > throttled-queue",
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

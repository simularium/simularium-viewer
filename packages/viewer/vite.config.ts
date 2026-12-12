/// <reference types="vitest/config" />
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { defineConfig, type Plugin } from "vite";

const fromHere = (path: string) =>
    fileURLToPath(new URL(path, import.meta.url));

const packageJson = JSON.parse(
    readFileSync(fromHere("./package.json"), "utf8")
);

// Everything a consumer installs alongside this package stays an import in the
// output, including subpaths such as "three/examples/jsm/...".
const externalPackages = [
    ...Object.keys(packageJson.dependencies),
    ...Object.keys(packageJson.peerDependencies),
];
const isExternal = (id: string) =>
    externalPackages.some((name) => id === name || id.startsWith(`${name}/`));

// The stylesheet is not imported by the library code. Consumers import it
// themselves from "@aics/simularium-viewer/style/style.css", so it is copied
// to that path as is.
const stylesheet = (): Plugin => ({
    name: "simularium-viewer:stylesheet",
    apply: "build",
    generateBundle() {
        this.emitFile({
            type: "asset",
            fileName: "style/style.css",
            source: readFileSync(fromHere("./src/viewport/index.css")),
        });
    },
});

export default defineConfig({
    // A relative base makes the web worker URL relative to the file that uses
    // it. With the default ("/") the worker would be looked up at the root of
    // whatever site the consuming app is served from.
    base: "./",
    plugins: [stylesheet()],
    build: {
        outDir: "es",
        target: "es2020",
        minify: false,
        lib: {
            entry: "src/index.ts",
            formats: ["es"],
        },
        rolldownOptions: {
            external: isExternal,
            output: {
                // One output file per source file, as the Babel build produced.
                preserveModules: true,
                preserveModulesRoot: "src",
                entryFileNames: "[name].js",
            },
        },
    },
    test: {
        environment: "jsdom",
        globals: true,
        setupFiles: ["./src/test/testSetup.ts"],
        coverage: {
            reporter: ["text", "json-summary", "json"],
        },
    },
});

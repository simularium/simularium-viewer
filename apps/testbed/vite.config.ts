import type { UserConfig } from "vite";
import react from "@vitejs/plugin-react";
import path from "path";

export default {
    plugins: [react()],
    define: {
        SIMULARIUM_USE_LOCAL_BACKEND: Boolean(
            process.env.SIMULARIUM_LOCAL_BACKEND || false
        ),
    },
    resolve: {
        dedupe: ["react", "react-dom"],
        alias: {
            "@aics/simularium-viewer": path.resolve(
                __dirname,
                "../../packages/viewer/es"
            ),
        },
    },
    optimizeDeps: {
        include: [],
    },
    server: {
        open: true,
        port: 8080,
        fs: {
            allow: ["../.."],
        },
    },
} satisfies UserConfig;
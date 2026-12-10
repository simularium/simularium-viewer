// Loaded by the Vitest setupFiles setting in vite.config.ts
import { Blob as CustomBlob } from "blob-polyfill";
globalThis.Blob = CustomBlob;

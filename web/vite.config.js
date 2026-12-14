import { bootMark } from "./scripts/boot-mark.mjs";
import { mermaidElk } from "./scripts/mermaid-elk.mjs";
import { pdfViewerAssets } from "./scripts/pdf-viewer-assets.mjs";
import { precompress } from "./scripts/precompress.mjs";
import { serifSlices } from "./scripts/serif-slices.mjs";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

const host = "127.0.0.1";
const proxy = { "/api": "http://127.0.0.1:8000" };

export default defineConfig({
  plugins: [react(), mermaidElk(), pdfViewerAssets(), serifSlices(), bootMark(), precompress()],
  server: { host, port: 5173, strictPort: true, proxy },
  preview: { host, port: 4173, strictPort: true, proxy },
  build: { manifest: true },
});

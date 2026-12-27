import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";

const offline = {
  name: "krikbuzz-offline",
  apply: "build",
  enforce: "post",
  async generateBundle(_options, bundle) {
    const worker = await readFile(new URL("./src/serviceWorker.js", import.meta.url), "utf8");
    const assets = Object.keys(bundle).filter(name => name.startsWith("assets/")).sort();
    const version = createHash("sha256").update(worker + assets.join(",")).digest("hex").slice(0, 16);
    const paths = ["/", "/manifest.webmanifest", "/icon-192.png", "/icon-512.png", "/krikbuzz-stadium.webp",
      ...assets.map(name => "/" + name)];
    this.emitFile({ type: "asset", fileName: "service-worker.js",
      source: "const version = " + JSON.stringify(version) + ";\nconst assets = " + JSON.stringify(paths) + ";\n" + worker });
  }
};

export default defineConfig({
  plugins: [react(), offline],
  server: { host: "localhost", port: 3000, strictPort: true },
  preview: { host: "localhost", port: 3000, strictPort: true },
  test: { environment: "jsdom" }
});

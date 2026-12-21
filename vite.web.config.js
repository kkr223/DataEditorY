// Multi-file web build for HTTP/HTTPS hosting (e.g. GitHub Pages).
// Keeps the CDB host in a dedicated ES module Web Worker, enables code
// splitting for browser caching, and serves static assets relative to `./`
// so the site works cleanly at both root (`/`) and repository subpaths.
import { cp, mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { svelte, vitePreprocess } from "@sveltejs/vite-plugin-svelte";
import { defineConfig } from "vite";
import { variantModulesPlugin } from "./scripts/vite-variant-plugin.mjs";

const WEB_SITE_ALIASES = {
  // The text workbench pulls in Monaco and its workers; the web variant has no script editing.
  "src/lib/components/TextEditorWorkbench.svelte": "src/standalone/shims/Empty.svelte",
};

const outDir = fileURLToPath(new URL("./build-web", import.meta.url));
const staticResourcesDir = fileURLToPath(new URL("./static/resources", import.meta.url));

/**
 * Copies the static resources needed by the web variant (`cover.jpg`, `strings/`)
 * into `build-web/resources` and emits `.nojekyll` for GitHub Pages.
 * @returns {import("vite").Plugin}
 */
function copyWebResourcesPlugin() {
  return {
    name: "dey-copy-web-resources",
    async closeBundle() {
      const targetResourcesDir = resolve(outDir, "resources");
      await mkdir(targetResourcesDir, { recursive: true });
      await Promise.all([
        cp(resolve(staticResourcesDir, "cover.jpg"), resolve(targetResourcesDir, "cover.jpg")),
        cp(resolve(staticResourcesDir, "strings"), resolve(targetResourcesDir, "strings"), { recursive: true }),
        writeFile(resolve(outDir, ".nojekyll"), ""),
      ]);
    },
  };
}

export default defineConfig({
  root: fileURLToPath(new URL("./src/standalone", import.meta.url)),
  base: "./",
  publicDir: false,
  plugins: [
    variantModulesPlugin({ variant: "web", aliases: WEB_SITE_ALIASES }),
    svelte({ preprocess: vitePreprocess() }),
    copyWebResourcesPlugin(),
  ],
  resolve: {
    alias: {
      "$app/env": fileURLToPath(new URL("./src/standalone/shims/app-env.ts", import.meta.url)),
    },
  },
  worker: {
    format: "es",
  },
  build: {
    outDir,
    emptyOutDir: true,
    chunkSizeWarningLimit: 1500,
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            {
              name: "vendor-i18n",
              test: /[/\\]node_modules[/\\]svelte-i18n[/\\]/,
            },
          ],
        },
      },
    },
  },
});

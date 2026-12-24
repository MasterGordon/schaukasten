import { cpSync } from "node:fs";
import { defineConfig } from "tsdown";

const core = "../core/src/";
export default defineConfig({
  // The sidecar runs in a process of its own; the extension host loads only extension.js.
  entry: { extension: "src/extension.ts", sidecar: core + "sidecar.ts", cli: "../cli/src/main.ts", "types-worker": core + "types-worker.ts" },
  format: "esm",
  platform: "node",
  target: "node24",
  minify: true,
  fixedExtension: false,
  inputOptions: { resolve: { conditionNames: ["schaukasten-source", "import", "node", "default"] } },
  deps: { alwaysBundle: [/^@schaukasten\//], neverBundle: ["vscode", "vite"] },
  onSuccess: () => cpSync("../core/assets", "assets", { recursive: true }),
});

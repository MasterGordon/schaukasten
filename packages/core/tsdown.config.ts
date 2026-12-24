import { defineConfig } from "tsdown";

export default defineConfig({
  entry: ["src/index.ts", "src/client.ts", "src/protocol.ts", "src/sidecar.ts", "src/types-worker.ts"],
  format: "esm",
  platform: "node",
  target: "node24",
  dts: true,
  fixedExtension: false,
});

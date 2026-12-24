import { mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "../src/path.ts";
import { expect, onTestFinished, test } from "vitest";
import { unbuilt } from "../src/plugins.ts";

test("an unbuilt workspace package is its source; relative imports are left alone", () => {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), "schaukasten-test-")));
  onTestFinished(() => rmSync(dir, { recursive: true, force: true }));
  const put = (f: string, text = "") => { mkdirSync(dirname(join(dir, f)), { recursive: true }); writeFileSync(join(dir, f), text); };
  put("common/package.json", '{ "name": "@x/common", "exports": { ".": "./dist/index.js", "./*": "./dist/index.js" } }');
  put("common/src/index.ts");
  put("common/debug.ts");
  put("app/src/a.ts");
  mkdirSync(join(dir, "app/node_modules/@x"), { recursive: true });
  symlinkSync(join(dir, "common"), join(dir, "app/node_modules/@x/common"), "junction");
  const { resolveId } = unbuilt();
  expect(resolveId("@x/common", join(dir, "app/src/a.ts"))).toBe(join(dir, "common/src/index.ts"));
  expect(resolveId("../debug", join(dir, "common/src/index.ts"))).toBeUndefined();
  expect(resolveId("../a.png?as=metadata", join(dir, "app/src/a.ts"))).toBeUndefined();
});

import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "../src/path.ts";
import { expect, onTestFinished, test } from "vitest";
import { findChrome } from "../src/browser.ts";
import { check } from "../src/check.ts";

const require = createRequire(import.meta.url);
const FILES = {
  "package.json": '{ "name": "fixture", "type": "module" }',
  "tsconfig.json": '{ "compilerOptions": { "jsx": "react-jsx", "module": "esnext", "moduleResolution": "bundler", "strict": true, "types": [] }, "include": ["src"] }',
  "src/Button.tsx": `import type { ReactElement } from "react";
export const Button = ({ kind, children }: { kind: "one" | "two"; children: string }): ReactElement => <button data-kind={kind}>{children}</button>;`,
  "src/Themed.tsx": `import { createContext, useContext, type ReactElement } from "react";
export const Theme = createContext<{ color: string } | null>(null);
export const Themed = (): ReactElement => <b style={{ color: useContext(Theme)!.color }}>themed</b>;`,
  "src/Nothing.tsx": "export const Nothing = (): null => null;",
  "src/Green.jsx": 'export function Green() { return <div style={{ width: 90, height: 40, background: "#0f0" }} />; }',
  "src/Blank.tsx": 'import type { ReactElement } from "react";\nexport const Blank = (): ReactElement => <div style={{ width: 90, height: 40, background: "#fff" }} />;',
};
const project = (more: Record<string, string> = {}, react = "react") => {
  const dir = mkdtempSync(join(tmpdir(), "schaukasten-test-"));
  // Windows keeps a folder that a process is in: this one after a check, and its type checker until it ends.
  onTestFinished(() => { process.chdir(tmpdir()); try { rmSync(dir, { recursive: true, force: true, maxRetries: 3 }); } catch (e) { if (process.platform !== "win32") throw e; } });
  for (const [f, text] of Object.entries({ ...FILES, ...more })) { mkdirSync(dirname(join(dir, f)), { recursive: true }); writeFileSync(join(dir, f), text); }
  mkdirSync(join(dir, "node_modules/@types"), { recursive: true });
  for (const [name, from] of [["react", react], ["react-dom", react.replace("react", "react-dom")], ["@types/react", "@types/react"]] as const)
    symlinkSync(dirname(require.resolve(from + "/package.json")), join(dir, "node_modules", name), "junction");
  return dir;
};
const statuses = async (dir: string) => {
  const { text, results } = await check({ dir });
  return { text, of: Object.fromEntries(results.map((r) => [r.label, r.status])) };
};

test.skipIf(!findChrome())("what renders, what fails and why; then with a wrapper", { timeout: 60_000 }, async () => {
  const bare = await statuses(project());
  expect(bare.of).toEqual({ Button: "ok", Themed: "error", Nothing: "empty", Blank: "empty", Green: "ok" });
  expect(bare.text).toContain("Cannot read properties of null (reading 'color')");
  const wrapped = await statuses(project({
    ".schaukasten/wrapper.tsx": 'import { Theme } from "../src/Themed";\nexport default ({ children }) => <Theme.Provider value={{ color: "red" }}>{children}</Theme.Provider>;',
  }));
  expect(wrapped.of).toEqual({ Button: "ok", Themed: "ok", Nothing: "empty", Blank: "empty", Green: "ok" });
});

test.skipIf(!findChrome())("React 18: a component that throws is an error, not an empty one", { timeout: 60_000 }, async () => {
  const { of, text } = await statuses(project({}, "react-18"));
  expect(of).toEqual({ Button: "ok", Themed: "error", Nothing: "empty", Blank: "empty", Green: "ok" });
  expect(text).toContain("Cannot read properties of null (reading 'color')");
});

test("a Chrome that does not run", { timeout: 30_000 }, async () => {
  const before = process.env.SCHAUKASTEN_CHROME;
  onTestFinished(() => { if (before === undefined) delete process.env.SCHAUKASTEN_CHROME; else process.env.SCHAUKASTEN_CHROME = before; });
  process.env.SCHAUKASTEN_CHROME = process.execPath; // knows none of the options and ends
  const { ok, text } = await check({ dir: project() });
  expect(ok).toBe(false);
  expect(text).toMatch(/ ended \(\d+\): .+/);
});

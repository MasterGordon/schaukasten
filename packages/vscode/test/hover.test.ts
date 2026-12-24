import { execSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, symlinkSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { findCode, launch, type Code } from "./code.ts";

const require = createRequire(import.meta.url);
const VSIX = join(import.meta.dirname, "../schaukasten.vsix");
const FILES = {
  "package.json": '{ "name": "fixture", "type": "module" }',
  "tsconfig.json": '{ "compilerOptions": { "jsx": "react-jsx", "module": "esnext", "moduleResolution": "bundler", "strict": true, "types": [], "paths": { "@/*": ["./src/*"] } }, "include": ["src"] }',
  "vite.config.ts": 'export default { resolve: { alias: { "@": new URL("./src", import.meta.url).pathname } } };',
  "src/Box.tsx": `type Props = { kind: "red" | "blue"; children?: string };
const COLORS = { red: "red", blue: "blue" };
export const Box = ({ kind, children }: Props) => <div style={{ width: 120, height: 60, background: COLORS[kind] }}>{children}</div>;
`,
  "src/Page.tsx": `import { Box } from "@/Box";
export const Page = () => (
  <main>
    <Box kind="blue" />
    <Box kind="red">text</Box>
  </main>
);
`,
  "src/Plain.jsx": 'export function Plain() {\n  return <div style={{ width: 120, height: 60, background: "#0f0" }} />;\n}\n',
  "src/Late.tsx": 'import { useEffect, useState } from "react";\nlet data = "";\nsetTimeout(() => { data = "here"; }, 700);\nexport const Late = () => {\n  const [got, set] = useState(data);\n  useEffect(() => { const t = setInterval(() => set(data), 20); return () => clearInterval(t); }, []);\n  return got ? <div style={{ width: 120, height: 60, background: "blue" }} /> : null;\n};\nexport const Never = () => null;\n',
  "src/Themed.tsx": 'import { useContext } from "react";\nimport { Theme } from "./theme";\nexport const Themed = () => {\n  const color = useContext(Theme);\n  if (!color) throw new Error("no theme");\n  return <div style={{ width: 120, height: 60, background: color }} />;\n};\n',
  "src/theme.ts": 'import { createContext } from "react";\nexport const Theme = createContext("");\n',
  "prompt.md": "\n",
  "src/Broken.tsx": 'export const Broken = () => { throw new Error("no such luck"); };\n',
};
const has = (h: { image?: { colors: Record<string, number> } }, color: string) => (h.image?.colors[color] ?? 0) > 0.15;

describe.skipIf(!findCode() || !existsSync(VSIX))("in VS Code", { timeout: 60_000 }, () => {
  let code: Code, dir: string;
  const put = (f: string, text: string) => { mkdirSync(dirname(join(dir, f)), { recursive: true }); writeFileSync(join(dir, f), text); };
  beforeAll(async () => {
    const scratch = realpathSync(mkdtempSync(join(tmpdir(), "schaukasten-code-")));
    dir = join(scratch, "project");
    for (const [f, text] of Object.entries(FILES)) put(f, text);
    mkdirSync(join(dir, "node_modules/@types"), { recursive: true });
    for (const name of ["react", "react-dom", "@types/react", "vite", "typescript"]) symlinkSync(dirname(require.resolve(name + "/package.json")), join(dir, "node_modules", name), "junction");
    code = await launch(dir, scratch, VSIX);
  }, 90_000);
  afterAll(async () => {
    if (process.env.SCHAUKASTEN_LOG) console.log(code?.log());
    await code?.close();
  });

  test("a definition: its variants, with the types below", async () => {
    await code.open("src/Box.tsx");
    const got = await code.hover("const Box", "Box");
    expect(has(got, "#f00") && has(got, "#00f")).toBe(true);
    await code.hover("const Box", "Box", (h) => !!h.image && h.text.includes("const Box"));
  });
  test("a usage: with its own props", async () => {
    await code.open("src/Page.tsx");
    const blue = await code.hover('<Box kind="blue"', "Box");
    expect([has(blue, "#00f"), has(blue, "#f00")]).toEqual([true, false]);
    const red = await code.hover('<Box kind="red"', "Box");
    expect([has(red, "#00f"), has(red, "#f00")]).toEqual([false, true]);
  });
  test("an edit that is not saved", async () => {
    await code.replace('<Box kind="blue"', "blue", "red");
    expect(has(await code.hover('<Box kind="red" />', "Box"), "#f00")).toBe(true);
    await code.open("src/Box.tsx");
    await code.replace('red: "red"', '"red"', "lime");
    const got = await code.hover("const Box", "Box", (h) => has(h, "#0f0"));
    expect(has(got, "#f00")).toBe(false);
  });
  test("an unsaved edit of another file", async () => {
    await code.open("src/Page.tsx");
    expect(has(await code.hover('<Box kind="red">', "Box"), "#0f0")).toBe(true);
  });
  test("JavaScript", async () => {
    await code.open("src/Plain.jsx");
    expect(has(await code.hover("function Plain", "Plain"), "#0f0")).toBe(true);
  });
  test("one whose data comes late, and one that shows nothing", async () => {
    await code.open("src/Late.tsx");
    expect(has(await code.hover("const Late", "Late", (h) => !!h.image || h.text.includes("No preview")), "#00f")).toBe(true);
    await code.hover("const Never", "Never", (h) => h.text.includes("No preview: it renders nothing that can be seen"));
  });
  test("a component that fails says why", async () => {
    await code.open("src/Broken.tsx");
    await code.hover("const Broken", "Broken", (h) => h.text.includes("No preview: no such luck"));
  });
  test("restarting", async () => {
    await code.command("Schaukasten: Restart Previews");
    await code.open("src/Plain.jsx");
    expect(has(await code.hover("function Plain", "Plain"), "#0f0")).toBe(true);
    expect(code.log().match(/ ready$/gm)).toHaveLength(2);
  });
  test("a setup that comes, changes and gets a fixture", async () => {
    const wrapper = (color: string) => put(".schaukasten/wrapper.tsx", `import { Theme } from "../src/theme";\nexport default ({ children }) => <Theme value="${color}">{children}</Theme>;\n`);
    const hover = (color: string) => code.hover("const Themed", "Themed", (h) => has(h, color));
    await code.open("src/Themed.tsx");
    await code.hover("const Themed", "Themed", (h) => h.text.includes("No preview: no theme") && h.text.includes("Copy a setup prompt"));
    wrapper("blue");
    await code.sleep(1000);
    await hover("#00f");
    wrapper("red");
    await code.sleep(1000);
    await hover("#f00");
    put(".schaukasten/fixtures/src/Themed.tsx", 'export const Themed = () => <div style={{ width: 120, height: 60, background: "lime" }} />;\n');
    await code.sleep(1000);
    await hover("#0f0");
  });
  test("the setup prompt, with a command that works", async () => {
    await code.command("Schaukasten: Copy Setup Prompt");
    await code.until("the message", 40_000, () => code.run(() => document.querySelector(".notification-toast")?.textContent?.includes("Setup prompt copied")));
    await code.open("prompt.md");
    await code.paste();
    const prompt = readFileSync(join(dir, "prompt.md"), "utf8");
    expect(prompt).toContain(dir);
    expect(prompt).toMatch(/renders nothing that can be seen\n.*\n? +Never  src\/Late.tsx/);
    const command = /^ +(.*) check( |$)/m.exec(prompt)![1]!;
    expect(execSync(command + " check --only Box", { cwd: dir, encoding: "utf8" })).toMatch(/1 of 1/);
  });
});

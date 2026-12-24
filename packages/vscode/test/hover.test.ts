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
  "src/Counter.tsx": `import { useContext, useState } from "react";
import { Theme } from "./theme";
import { WORD } from "./word";
export const Other = () => (
  <p>the other one</p>
);
export const Counter = ({ tone, busy }: { tone: "soft" | "loud"; busy?: boolean }) => {
  const [n, set] = useState(0), [text, setText] = useState("");
  const dark = matchMedia("(prefers-color-scheme: dark)").matches;
  return (
    <section>
      <button onClick={() => set(n + 1)}>add</button>
      <input value={text} onChange={(e) => setText(e.target.value)} />
      <output>{[WORD, tone, n, text, busy ? "busy" : "idle", dark ? "dark" : "light", useContext(Theme)].join(" ")}</output>
    </section>
  );
};
`,
  "src/word.ts": 'export const WORD = "one";\n',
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
    // Undone, it is the file's again.
    await code.key("z", process.platform === "darwin" ? 4 : 2);
    await code.hover("const Box", "Box", (h) => has(h, "#f00"));
    await code.replace('red: "red"', '"red"', "lime");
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
  describe("the panel", () => {
    const says = async (text: string) => {
      let last = "";
      await code.until("it", 15_000, async () => (last = await code.inside("page", () => document.body.innerText.replace(/\s+/g, " "))).includes(text)).catch(async () => { if (process.env.SCHAUKASTEN_SHOT) await code.screenshot(process.env.SCHAUKASTEN_SHOT); throw new Error(`the panel does not say "${text}" but "${last}"`); });
    };
    const set = (selector: string, value: string | boolean) => code.inside("controls", (s, v) => {
      const e = document.querySelector(s) as HTMLInputElement;
      if (typeof v === "boolean") e.checked = v; else e.value = v;
      e.dispatchEvent(new Event("change"));
    }, selector, value);
    test("is live: a click, typing", async () => {
      await code.open("src/Counter.tsx", 7);
      await code.command("Schaukasten: Open Preview to the Side");
      await says("one soft 0 idle");
      await says("one loud 0 idle light");
      await code.click("button");
      await says("one loud 1 idle");
      await code.click("input");
      await code.type("hello");
      await says("one loud 1 hello idle");
    });
    test("reaches nothing but the project", async () => {
      expect(await code.inside("page", () => Promise.all(["https://example.com/", "http://127.0.0.1:9/", "/src/word.ts"].map((u) => fetch(u).then((r) => r.status, (e) => String(e)))))).toEqual(["TypeError: Failed to fetch", "TypeError: Failed to fetch", 200]);
      expect(await code.inside("page", () => new Promise((done) => { document.addEventListener("securitypolicyviolation", (e) => done(e.blockedURI)); fetch("http://127.0.0.1:9/").catch(() => {}); }))).toBe("http://127.0.0.1:9/");
    });
    test("variants, light and dark", async () => {
      await set("[data-prop=tone]", "0");
      await code.until("one variant", 5000, () => code.inside("page", () => document.querySelectorAll("output").length === 1));
      await says("one loud 0");
      await set("[data-prop=busy]", true);
      await says("busy");
      await set("#theme", "dark");
      await says("busy dark");
      expect(await code.inside("page", () => [document.documentElement.className, getComputedStyle(document.body).backgroundColor])).toEqual(["dark", "rgb(24, 24, 27)"]);
      await set("#theme", "light");
      await says("busy light");
    });
    test("follows the cursor and what is typed", async () => {
      await code.open("src/Counter.tsx", 5);
      await says("the other one");
      await code.replace("the other one", "other", "very");
      await says("the very one");
      await code.replace("the very one", "very", "x}");
      expect(await code.until("the reason", 10_000, () => code.inside("controls", () => { const p = document.querySelector<HTMLElement>("#why")!; return !p.hidden && p.innerText; }))).toMatch(/^\S[^\n]+ \(src\/Counter.tsx:5:\d+\)\s*$/);
      await says("the very one");
      await code.key("z", process.platform === "darwin" ? 4 : 2);
      await code.until("no message", 10_000, () => code.inside("controls", () => document.querySelector<HTMLElement>("#why")!.hidden));
      await code.open("src/Counter.tsx", 7);
      await says("one loud 0 busy light");
    });
    test("one that fails says why and offers the setup", async () => {
      await code.open("src/Broken.tsx");
      const why = await code.until("the reason", 10_000, () => code.inside("controls", () => { const p = document.querySelector<HTMLElement>("#why")!; return !p.hidden && p.innerText; }));
      expect(why).toBe("no such luck Copy a setup prompt for your coding agent");
      await code.open("src/Counter.tsx", 7);
      await says("one loud 0 busy light");
    });
    test("another file changes, then the setup", async () => {
      put("src/word.ts", 'export const WORD = "two";\n');
      await says("two loud 0 busy light red");
      put(".schaukasten/wrapper.tsx", 'import { Theme } from "../src/theme";\nexport default ({ children, theme }) => <Theme value={"wrapped " + theme}>{children}</Theme>;\n');
      await says("two loud 0 busy light wrapped light");
    });
  });
  test("the setup prompt, with a command that works", async () => {
    await code.command("Schaukasten: Copy Setup Prompt");
    await code.until("the message", 40_000, () => code.run(() => document.querySelector(".notification-toast")?.textContent?.includes("Setup prompt copied")));
    await code.open("prompt.md");
    await code.paste();
    const prompt = readFileSync(join(dir, "prompt.md"), "utf8");
    // VS Code writes a Windows drive in lower case.
    expect(prompt.toLowerCase()).toContain(dir.toLowerCase());
    expect(prompt).toMatch(/renders nothing that can be seen\n.*\n? +Never  src\/Late.tsx/);
    const command = /^ +(.*) check( |$)/m.exec(prompt)![1]!;
    expect(execSync(command + " check --only Box", { cwd: dir, encoding: "utf8" })).toMatch(/1 of 1/);
  });
});

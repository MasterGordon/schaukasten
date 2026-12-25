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
  "src/Card.tsx": `import { useState } from "react";
export type Item = { id: string; title: string; note?: string; tags: string[]; parts: Item[] };
export const Card = ({ item, label, size }: { item: Item; label?: string; size?: number }) => {
  const [n, set] = useState(0);
  const all = [item.id, item.title, item.note, item.tags.join("+"), item.parts.length, label, n];
  const end = "old", text = [...all, end].join(" ");
  return <button onClick={() => set(n + 1)} style={{ width: size ?? 200 }}>{text}</button>;
};
const Inner = () => { const [n, set] = useState(0); return <button onClick={() => set(n + 1)}>inner {n}</button>; };
export const Outer = () => <p>outer <Inner /></p>;
`,
  "src/data.ts": 'import type { Item } from "./Card";\nexport const items: Item[] = [{ id: "7", title: "Real", tags: ["x"], parts: [] }];\n',
  "src/List.tsx": 'import { Card } from "./Card";\nimport { items } from "./data";\nexport const List = ({ user }: { user: string }) => (\n  <ul>{items.map((item) => <Card key={item.id} item={item} label={user} />)}</ul>\n);\n',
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
      // Not while it is being written, only once it is saved.
      await code.sleep(1500);
      expect(await code.inside("controls", () => document.querySelector<HTMLElement>("#why")!.hidden)).toBe(true);
      await says("the very one");
      await code.key("s", process.platform === "darwin" ? 4 : 2);
      expect(await code.until("the reason", 10_000, () => code.inside("controls", () => { const p = document.querySelector<HTMLElement>("#why")!; return !p.hidden && p.innerText; }))).toMatch(/^\S[^\n]+ \(src\/Counter.tsx:5:\d+\)\s*$/);
      await says("the very one");
      await code.key("z", process.platform === "darwin" ? 4 : 2);
      await code.until("no message", 10_000, () => code.inside("controls", () => document.querySelector<HTMLElement>("#why")!.hidden));
      await code.key("s", process.platform === "darwin" ? 4 : 2);
      await says("the very one");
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
  describe("the panel, with data", () => {
    const text = () => code.inside("page", () => document.body.innerText.replace(/\s+/g, " ").trim());
    const says = async (wanted: string) => { let last = ""; await code.until("it", 15_000, async () => (last = await text()) === wanted).catch(() => { throw new Error(`the panel does not say "${wanted}" but "${last}"`); }); };
    const write = (selector: string, value: string) => code.inside("controls", (s, v) => { const e = document.querySelector(s) as HTMLInputElement; e.value = v; e.dispatchEvent(new Event(e.tagName === "SELECT" ? "change" : "input")); }, selector, value);
    test("samples of an object: what may be missing, lists that differ", async () => {
      await code.open("src/Card.tsx", 3);
      await code.command("Schaukasten: Open Preview to the Side");
      await says("a1b2c3 Title Note Tag 1+Tag 2+Tag 3 0 0 old");
    });
    test("text and numbers are written in", async () => {
      await write("[data-prop=label]", "mine");
      await says("a1b2c3 Title Note Tag 1+Tag 2+Tag 3 0 mine 0 old");
      await write("[data-prop=size]", "2000");
      const sizes = () => code.inside("page", () => [innerWidth, document.querySelector("button")!.getBoundingClientRect().width]);
      await code.until("the width", 5000, async () => { const [all, of] = await sizes(); return of === 2000 && all === 1600; });
      await write("[data-prop=size]", "");
      await write("#width", "390");
      await code.until("a phone's width", 5000, async () => (await sizes())[0] === 390);
      // The project's own replace them, and one that is gone is not kept.
      const offered = () => code.inside("controls", () => [...document.querySelectorAll<HTMLOptionElement>("#width option")].map((o) => o.text + o.value).join());
      expect(await offered()).toBe("Panel's,Phone390,Tablet768,Desktop1280");
      put(".vscode/settings.json", '{ "schaukasten.widths": { "Small": 500, "Wrong": "x" } }');
      await code.until("the project's widths", 5000, async () => (await offered()) === "Panel's,Small500");
      await code.until("the panel's width", 5000, async () => (await sizes())[0] !== 390);
      await write("#width", "500");
      await code.until("the project's width", 5000, async () => (await sizes())[0] === 500);
      put(".vscode/settings.json", "{}");
      await code.until("the defaults", 5000, async () => (await offered()) === "Panel's,Phone390,Tablet768,Desktop1280");
      await write("[data-prop=label]", "");
      await says("a1b2c3 Title Note Tag 1+Tag 2+Tag 3 0 0 old");
    });
    test("an edit keeps the state, another hook starts anew", async () => {
      await code.click("button");
      await says("a1b2c3 Title Note Tag 1+Tag 2+Tag 3 0 1 old");
      await code.replace('const end = "old"', "old", "new");
      await says("a1b2c3 Title Note Tag 1+Tag 2+Tag 3 0 1 new");
      await code.replace("const [n, set] = useState(0);", "0", "5");
      await says("a1b2c3 Title Note Tag 1+Tag 2+Tag 3 0 5 new");
      await code.open("src/Card.tsx", 10);
      await says("outer inner 0");
      await code.click("button");
      await says("outer inner 1");
      await code.replace("<p>outer", "outer", "around");
      await says("around inner 1");
    });
    test("a file that is new, and a prop that is not saved yet", async () => {
      put("src/New.tsx", "type Props = { city: string;\n  /** From 1-3 */\n  rating: number;\n  /** @example Tyrol */\n  region: string };\nexport const New = ({ city, rating, region }: Props) => <p>{[city, rating, region].join(' ')}</p>;\n");
      await code.sleep(500);
      await code.open("src/New.tsx", 1);
      await says("City 2 Tyrol");
      await code.replace("type Props = { city: string", "string", "string[]");
      await says("City 1,City 2,City 3 2 Tyrol");
    });
    test("a usage has the real data, and samples for what only the app knows", async () => {
      await code.open("src/List.tsx", "4:30");
      await says("7 Real x 0 5 new");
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

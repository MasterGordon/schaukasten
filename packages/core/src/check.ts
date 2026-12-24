// Renders every component of a project and says which do not render, and why.
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "./path.ts";
import type { Page } from "./browser.ts";
import { Host } from "./host.ts";
import { blank } from "./png.ts";
import { files, FOLDER } from "./project.ts";
import { exportsOf } from "./source.ts";
import type { Component } from "./types.ts";

export type CheckOptions = { dir: string; tools?: string; only?: string; sample?: number; say?: (...words: unknown[]) => void; progress?: (done: number, of: number) => void };
export type Result = {
  file: string; name: string; label: string; component?: Component; fixture: boolean;
  status: "ok" | "error" | "empty" | "skip"; message?: string; within?: string[]; html?: string; width?: number; height?: number; image?: string;
};
/** ok: whether the project could be served at all. */
export type Report = { ok: boolean; text: string; results: Result[]; /** Whether only some of the components were rendered. */ sampled?: boolean };

const SHEET = 40;
const PAGES = 4;
const cause = (r: Result) =>
  r.status === "empty" ? "renders nothing that can be seen"
    : /must be used within|must be (used )?(in|inside|a child)\b.* (a |an |the )?[<`']?[A-Z]/.test(r.message!) && !/provider/i.test(r.message!) ? "is a part that must be used within its parent (such as an item in its menu)"
    : r.message!.split("\n")[0]!.replace(/^Failed to resolve import ("[^"]*").*/, "Failed to resolve import $1");

export const check = async ({ dir: at, tools, only, sample, say = () => {}, progress = () => {} }: CheckOptions): Promise<Report> => {
  const began = performance.now(), dir = resolve(at);
  const stop = (text: string): Report => ({ ok: false, text, results: [] });
  const host = new Host({ dir, tools, say });
  let results: Result[] = [];
  let sources: string[];
  try { sources = files(dir, await host.config); } catch (e) { return stop((e as Error).message); }
  for (const file of sources)
    for (const [label, name] of exportsOf(readFileSync(join(dir, file), "utf8")))
      if (!/^[A-Z0-9_]+$/.test(label) || label.length < 3) results.push({ file, name, label, status: "skip", fixture: !!host.fixtureOf(join(dir, file)) });
  if (only) results = results.filter((r) => new RegExp(only).test(r.file + " " + r.label));
  const total = results.length;
  let seen = 0;
  if (sample && total > sample) results = Array.from({ length: sample }, (_, i) => results[Math.floor((i * total) / sample)]!);
  if (!results.length) return stop("No components found in " + dir + (only ? " that match " + only : ""));

  // ---- their props
  let untyped = 0;
  for (const file of new Set(results.map((r) => r.file))) {
    const components = await host.typesOf(resolve(dir, file));
    if (!components) { untyped++; continue; }
    for (const r of results) if (r.file === file) r.component = components.find((c) => c.name === r.name);
    // The checker saw the file and says these are no components.
    results = results.filter((r) => r.file !== file || r.component || r.fixture);
  }
  say(results.length, "components,", untyped, "files without types");

  // ---- rendering
  const out = join(dir, FOLDER, "out");
  if (!only) rmSync(out, { recursive: true, force: true });
  mkdirSync(out, { recursive: true });
  writeFileSync(join(out, ".gitignore"), "*\n");
  const render = async (page: Page, r: Result) => {
    const got = await host.show(page, { file: resolve(dir, r.file), name: r.name }, r.label);
    r.status = got.status;
    r.message = got.status === "error" ? got.message : undefined;
    r.within = got.status === "error" ? got.within : undefined;
    r.html = got.status === "empty" ? got.html : undefined;
    if (got.status === "ok") {
      const picture = Buffer.from(await host.shoot(page, got), "base64");
      if (blank(picture)) { r.status = "empty"; return false; }
      r.width = Math.round(got.width);
      r.height = Math.round(got.height);
      r.image = (r.file.replace(/\.[jt]sx$/, "") + "." + r.label).replace(/[^\w.-]+/g, "-") + ".png";
      writeFileSync(join(out, r.image), picture);
    }
    return got.status === "error" && !!got.hung;
  };
  const each = async (todo: Result[], anew: boolean) => {
    const queue = [...todo];
    await Promise.all(Array.from({ length: Math.min(PAGES, queue.length) }, async () => {
      let page = await host.page();
      for (let r; (r = queue.shift()); ) {
        const hung = await render(page, r).catch((e) => { r!.status = "error"; r!.message = String(e.message); return true; });
        if (!anew) progress(++seen, results.length);
        if ((hung || anew) && queue.length) page = await host.page(page);
      }
      page.close();
    }));
  };
  try {
    await host.start([...new Set(results.map((r) => resolve(dir, r.file)))], { sources: sources.map((f) => resolve(dir, f)) });
    // The first page has Vite bundle the dependencies; the others wait for it.
    (await host.page()).close();
  } catch (e) { return stop((e as Error).message); }
  await each(results, false);
  say("first pass:", results.filter((r) => r.status === "ok").length);
  // Again on a page of its own: a dependency bundled late, or what another component left behind, is no fault of it.
  await each(results.filter((r) => r.status === "error" || r.status === "empty"), true);
  results = results.filter((r) => r.status !== "skip");
  const ok = results.filter((r) => r.status === "ok");
  say("second pass:", ok.length);

  const sheets: string[] = [];
  for (let i = 0; i < ok.length; i += SHEET) {
    const figures = ok.slice(i, i + SHEET).map((r) => `<figure><div><img src="data:image/png;base64,${readFileSync(join(out, r.image!)).toString("base64")}"></div><figcaption>${r.label}</figcaption></figure>`).join("");
    sheets.push(FOLDER + "/out/sheet-" + (sheets.length + 1) + ".png");
    writeFileSync(join(dir, sheets.at(-1)!), await host.picture(`<style>body{margin:12px;background:#667;font:13px sans-serif;color:#fff;display:flex;flex-wrap:wrap;gap:12px}figure{margin:0;width:280px}div{height:170px;display:grid;place-items:center;background:#556;overflow:hidden}img{max-width:280px;max-height:170px}</style>${figures}`, 1500));
  }

  // ---- the report
  const { kind, dropped, styles } = host.served;
  const lines = [
    `${ok.length} of ${results.length} components render${sample && total > sample ? ` (a sample; the project has about ${total})` : ""}, in ${((performance.now() - began) / 1000).toFixed(0)} s.`,
    `Served by: ${kind}${dropped.length ? "; plugins left out: " + dropped.join(", ") : ""}.`,
    "Global styles: " + (styles.length ? styles.join(", ") : "none found") + ".",
  ];
  if (untyped) lines.push(`No types for ${untyped} files (no tsconfig covers them, or there is no TypeScript 7): their components get no props.`);
  for (const [why, of] of Map.groupBy(host.problems, (p) => p.why.split("\n")[0]!)) {
    const what = of.map((p) => p.what);
    lines.push(`PROBLEM for every component: ${what.slice(0, 3).join(", ")}${what.length > 3 ? ` and ${what.length - 3} more` : ""} ${what.length > 1 ? "do" : "does"} not load: ${why}`);
  }
  const groups = [...Map.groupBy(results.filter((r) => r.status !== "ok"), cause)].sort((a, b) => b[1].length - a[1].length);
  if (groups.length) lines.push("", "What does not render, by cause:");
  for (const [why, rs] of groups.slice(0, 40)) {
    lines.push(`${String(rs.length).padStart(4)}  ${why.slice(0, 260)}`);
    for (const r of rs.slice(0, 5)) lines.push(`        ${r.label}  ${r.file}${r.within?.length ? "  (in " + r.within.join(" < ") + ")" : ""}${r.fixture ? "  [has a fixture]" : ""}`);
    if (rs.length > 5) lines.push(`        and ${rs.length - 5} more`);
  }
  if (groups.length > 40) lines.push(`      and ${groups.length - 40} more causes`);
  lines.push("", `Details: ${FOLDER}/out/report.json (every component, its props and its error).` + (sheets.length ? " Pictures: " + sheets.join(", ") + "." : ""));
  writeFileSync(join(out, "report.json"), JSON.stringify(results.map(({ component, ...r }) => ({
    ...r, props: component?.props.map((p) => p.name + (p.optional ? "?" : "") + ": " + p.type.slice(0, 200)),
  })), null, 1));
  return { ok: true, text: lines.join("\n"), results, sampled: !!sample && total > sample };
};

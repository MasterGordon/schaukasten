// The process an editor starts: node sidecar.js <package folder> [folder for tools]. It keeps nothing on disk but there.
import { createInterface } from "node:readline";
import { relative, slash } from "./path.ts";
import type { Page } from "./browser.ts";
import { Host } from "./host.ts";
import { encode, type Request, type Size } from "./protocol.ts";
import { exportsOf, find, near, type Found } from "./source.ts";

const [, , dir, tools] = process.argv;
if (!dir) throw new Error("usage: sidecar <package folder> [folder for tools]");
const began = performance.now();
// Only answers go to stdout: a project's plugins print there too.
const write = process.stdout.write.bind(process.stdout);
process.stdout.write = ((_: unknown, a: unknown, b: unknown) => { const done = typeof a === "function" ? a : b; if (typeof done === "function") done(); return true; }) as typeof write;
const send = (...of: Parameters<typeof encode>) => { write(encode(...of)); };
const say = (...words: unknown[]) => send({ kind: "log", message: (performance.now() - began).toFixed(0).padStart(6) + " " + words.join(" ") });
process.on("unhandledRejection", (e) => say("unhandled", e));

const host = new Host({ dir, tools, say, mock: !!process.env.SCHAUKASTEN_MOCK });
let page: Page, begun: Promise<void> | undefined;
const start = (file: string) => (begun ??= (async () => {
  await host.start([file], { watch: true });
  page = await host.page();
  for (const p of host.problems) say("problem:", p.what, p.why.split("\n")[0]);
  say("ready");
})().catch((e) => {
  // Not kept: the next hover starts another process, by then with what was missing. What is being fetched is finished first.
  host.typesOf(file).finally(() => setTimeout(quit, 100));
  throw e;
}));

type Shown = { name: string; width: number; height: number; image: Buffer };
const frames = new Map<string, Shown>();
let later: NodeJS.Timeout;
host.onChange = () => { frames.clear(); clearTimeout(later); if (paneled) later = setTimeout(() => panel().catch(say), 30); };
// After what is being drawn without it.
if (host.mock) host.mock.onNew = () => { exclusive(async () => { frames.clear(); if (paneled) panel().catch(say); }); };
host.onGone = (why) => { say(why); setTimeout(quit, 100); };
// The next hover starts another process, with the setup as it is then.
host.onSetup = () => { exclusive(async () => { say("the setup changed"); quit(); }); };
const key = (found: Found, s: Size) => JSON.stringify([found, Math.round(s.maxWidth), Math.round(s.maxHeight), s.scale]);

let current = 0; // the show whose frames are wanted
let clip = { x: 0, y: 0, width: 1, height: 1 }, scale = 1, fit = 1;
let turn: Promise<unknown> = Promise.resolve();
const exclusive = <T>(work: () => Promise<T>): Promise<T> => {
  const next = turn.then(work, work);
  turn = next.catch(() => {});
  return next;
};

const attempt = async (found: Found) => {
  let at = await host.show(page, found);
  // A dependency found late has Vite bundle again, and the page's old copies are gone: once more on a new page.
  if (at.status === "error") {
    page = at.hung ? await host.page(page) : (await host.reload(page), page);
    if (!at.hung) at = await host.show(page, found);
  }
  // Data that took its time while everything started.
  if (at.status === "empty") at = await host.show(page, found);
  return at;
};
const render = async (found: Found, size: Size): Promise<{ shown: Shown; data: string } | { error?: string }> => {
  const at = await attempt(found);
  if (at.status !== "ok") return { error: at.status === "error" ? at.message : at.status === "empty" ? "it renders nothing that can be seen" : undefined };
  fit = Math.min(1, size.maxWidth / at.width, size.maxHeight / at.height);
  clip = at;
  scale = fit * size.scale;
  const data = await host.shoot(page, clip, scale);
  let image = Buffer.from(data, "base64");
  for (const quality of [90, 70, 40]) if (image.length > (size.maxBytes ?? Infinity)) image = Buffer.from(await host.shoot(page, clip, scale, quality), "base64");
  const shown = { name: found.name, width: at.width * fit, height: at.height * fit, image };
  frames.set(key(found, size), shown);
  return { shown, data };
};
const frame = (id: number, { image, ...of }: Shown) => send({ kind: "frame", id, ...of }, image);

const show = async (ask: Extract<Request, { op: "show" }>) => {
  current = ask.id;
  const t = performance.now();
  if (host.edited(ask.edits)) frames.clear();
  const found = find(ask.path, host.sourceOf(ask.path), ask.line, ask.column);
  const told = (what: string) => say("show", found?.name ?? "nothing", (performance.now() - t).toFixed(0) + " ms" + what);
  if (!found) return send({ kind: "none", id: ask.id });
  const as = key(found, ask), cached = frames.get(as);
  if (cached) { frame(ask.id, cached); told(", kept"); }
  if (cached && !ask.live) return;
  host.typesOf(found.file);
  await start(found.file);
  await exclusive(async () => {
    if (current !== ask.id) return told(", no longer asked for");
    const got = await render(found, ask);
    if (!("shown" in got)) told(": " + (got.error ?? "not a component"));
    if (!("shown" in got)) return got.error ? send({ kind: "error", id: ask.id, name: found.name, message: got.error }) : send({ kind: "none", id: ask.id });
    told("");
    if (!cached?.image.equals(got.shown.image)) frame(ask.id, got.shown);
    if (ask.live) play(ask.id, got.data, got.shown, as);
  });
};

let awake = () => {};
/** Frames while it shows: 60 a second while they change, 10 when a second went by without a change. */
const play = async (id: number, last: string, shown: Shown, as: string) => {
  for (let still = 0; current === id; ) {
    const t = performance.now();
    const data = await host.shoot(page, clip, scale).catch(() => last);
    if (current !== id) break;
    if (data !== last) {
      last = data;
      still = 0;
      const now = { ...shown, image: Buffer.from(data, "base64") };
      // The next hover starts from what showed last, not from the first frame of a fade.
      if (frames.has(as)) frames.set(as, now);
      frame(id, now);
    } else still++;
    const pause = still > 60 ? 100 : 16.6 - (performance.now() - t);
    await Promise.race([new Promise((done) => setTimeout(done, Math.max(1, pause))), new Promise<void>((done) => { awake = done; })]);
  }
};

const hide = (id?: number) => {
  if (id !== undefined && id !== current) return;
  current = 0;
  exclusive(async () => { if (!current && page) await page.call("window.__hide", 0); });
};

const open = async (ask: Extract<Request, { op: "open" }>) => {
  host.typesOf(ask.path);
  await start(ask.path);
  for (const name of exportsOf(host.sourceOf(ask.path)).values()) {
    const found = { file: ask.path, name };
    if (!frames.has(key(found, ask))) await exclusive(async () => { if (!current) await render(found, ask); });
  }
  say("opened", relative(dir, ask.path));
};

let paneled: Found | undefined;
const panel = async (ask?: Extract<Request, { op: "panel" }>, reload = false) => {
  if (ask && !ask.path) return void (paneled = undefined);
  if (ask?.path) {
    if (host.edited(ask.edits)) frames.clear();
    paneled = near(ask.path, host.sourceOf(ask.path), ask.line ?? 0, ask.column ?? 0) ?? paneled;
  }
  const found = paneled;
  if (!found) return send({ kind: "panel" });
  try {
    host.typesOf(found.file);
    await start(found.file);
    const live = await host.live(found);
    if (paneled === found) send({ kind: "panel", ...live, reload });
  } catch (e) { send({ kind: "panel", error: (e as Error).message.split("\n")[0]! }); }
};
const unloaded = async () => {
  const found = paneled;
  if (!found) return;
  const got = await exclusive(() => attempt(found));
  if (paneled !== found) return;
  if (got.status === "error") send({ kind: "panel", error: got.message }); else await panel(undefined, true);
};

const pointer = async (m: Extract<Request, { op: "pointer" }>) => {
  if (!current) return;
  const at = m.type === "leave" ? { x: 1, y: 799 } : { x: clip.x + m.x / fit, y: clip.y + m.y / fit };
  awake();
  if (m.type !== "click") return page.send("Input.dispatchMouseEvent", { type: "mouseMoved", ...at });
  for (const type of ["mousePressed", "mouseReleased"]) await page.send("Input.dispatchMouseEvent", { type, button: "left", clickCount: 1, ...at });
};

// It takes most of a gigabyte with Chrome and the type checker: gone when nobody asks for a while, unless the panel shows.
const IDLE = Number(process.env.SCHAUKASTEN_IDLE ?? 600_000);
let idle: NodeJS.Timeout;
const rest = () => { clearTimeout(idle); idle = setTimeout(() => { if (paneled) return rest(); say("not used for a while: stopping"); quit(); }, IDLE); };
rest();

const lines = createInterface({ input: process.stdin });
lines.on("line", (line) => {
  rest();
  const m: Request = JSON.parse(line);
  if ("path" in m && m.path) m.path = slash(m.path);
  if ("edits" in m && m.edits) m.edits = Object.fromEntries(Object.entries(m.edits).map(([f, text]) => [slash(f), text]));
  if (m.op === "show") show(m).catch((e) => send({ kind: "error", id: m.id, message: String(e?.message ?? e).split("\n")[0]! }));
  else if (m.op === "open") open(m).catch((e) => say(e));
  else if (m.op === "pointer") pointer(m).catch(() => {});
  else if (m.op === "hide") hide(m.id);
  else if (m.op === "panel") panel(m).catch(say);
  else if (m.op === "unloaded") unloaded().catch(say);
});
const quit = () => process.exit(0);
lines.on("close", quit);
process.on("SIGTERM", quit);
process.on("SIGINT", quit);
process.on("SIGHUP", quit);

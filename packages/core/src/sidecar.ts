// The process an editor starts: node sidecar.js <package folder> [folder for tools]. It keeps nothing on disk but there.
import { createInterface } from "node:readline";
import { relative, slash } from "./path.ts";
import type { Page } from "./browser.ts";
import { Host } from "./host.ts";
import { encode, type Request, type Size } from "./protocol.ts";
import { exportsOf, find, type Found } from "./source.ts";

const [, , dir, tools] = process.argv;
if (!dir) throw new Error("usage: sidecar <package folder> [folder for tools]");
const began = performance.now();
// Only answers go to stdout: a project's plugins print there too.
const write = process.stdout.write.bind(process.stdout);
process.stdout.write = ((_: unknown, a: unknown, b: unknown) => { const done = typeof a === "function" ? a : b; if (typeof done === "function") done(); return true; }) as typeof write;
const send = (...of: Parameters<typeof encode>) => { write(encode(...of)); };
const say = (...words: unknown[]) => send({ kind: "log", message: (performance.now() - began).toFixed(0).padStart(6) + " " + words.join(" ") });
process.on("unhandledRejection", (e) => say("unhandled", e));

const host = new Host({ dir, tools, say });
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
host.onChange = () => frames.clear();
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

const render = async (found: Found, size: Size): Promise<{ shown: Shown; data: string } | { error?: string }> => {
  let at = await host.show(page, found);
  // A dependency found late has Vite bundle again, and the page's old copies are gone: once more on a new page.
  if (at.status === "error") {
    page = at.hung ? await host.page(page) : (await host.reload(page), page);
    if (!at.hung) at = await host.show(page, found);
  }
  // Data that took its time while everything started.
  if (at.status === "empty") at = await host.show(page, found);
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
  if (ask.text !== undefined && host.edited(ask.path, ask.text)) frames.clear();
  const found = find(ask.path, ask.text ?? host.sourceOf(ask.path), ask.line, ask.column);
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

const pointer = async (m: Extract<Request, { op: "pointer" }>) => {
  if (!current) return;
  const at = m.type === "leave" ? { x: 1, y: 799 } : { x: clip.x + m.x / fit, y: clip.y + m.y / fit };
  awake();
  if (m.type !== "click") return page.send("Input.dispatchMouseEvent", { type: "mouseMoved", ...at });
  for (const type of ["mousePressed", "mouseReleased"]) await page.send("Input.dispatchMouseEvent", { type, button: "left", clickCount: 1, ...at });
};

const lines = createInterface({ input: process.stdin });
lines.on("line", (line) => {
  const m: Request = JSON.parse(line);
  if ("path" in m) m.path = slash(m.path);
  if (m.op === "show") show(m).catch((e) => send({ kind: "error", id: m.id, message: String(e?.message ?? e).split("\n")[0]! }));
  else if (m.op === "open") open(m).catch((e) => say(e));
  else if (m.op === "pointer") pointer(m).catch(() => {});
  else if (m.op === "hide") hide(m.id);
});
const quit = () => process.exit(0);
lines.on("close", quit);
process.on("SIGTERM", quit);
process.on("SIGINT", quit);

// One project being shown: its Vite server, a Chrome, the type checker, and the pages components render on.
import { spawn } from "node:child_process";
import { createServer } from "node:net";
import { createHash } from "node:crypto";
import { cp, rename, rm } from "node:fs/promises";
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { isAbsolute, join, relative, resolve, served, slash } from "./path.ts";
import { Worker } from "node:worker_threads";
import { Browser, type Page } from "./browser.ts";
import { Mock } from "./mock.ts";
import { attributes, FOLDER, globalStyles, loadConfig, viteOf, type Config } from "./project.ts";
import { exportsOf, type Found, type Usage } from "./source.ts";
import type { Component } from "./types.ts";

const PRE = "/__schaukasten__/";
const VIEW = { width: 1100, height: 800 };
const LIMIT = 12_000;
const ASSETS = join(import.meta.dirname, "../assets");
const literal = (f: string) => f.replace(/[\\()[\]{}!*?+@$]/g, "\\$&");
const within = <T>(work: Promise<T>, ms: number, why: string) => {
  let timer: NodeJS.Timeout;
  return Promise.race([work, new Promise<never>((_, no) => { timer = setTimeout(() => no(new Error(why)), ms); })]).finally(() => clearTimeout(timer));
};

/** Asked for port 0, Vite takes 5173: the one the project's own dev server wants. */
const freePort = () => new Promise<number>((done, fail) => {
  const s = createServer().on("error", fail).listen(0, "127.0.0.1", () => { const { port } = s.address() as { port: number }; s.close(() => done(port)); });
});

/** What Vite bundled of the dependencies, kept from one process to the next in the folder for tools. */
export const KEPT = "deps-";
const SCRATCH = "schaukasten-";
/** What processes that crashed left behind. */
const sweep = () => {
  for (const name of readdirSync(tmpdir())) {
    const pid = Number(new RegExp("^" + SCRATCH + "(\\d+)-").exec(name)?.[1]);
    if (!pid) continue;
    try { process.kill(pid, 0); } catch (e) { if ((e as NodeJS.ErrnoException).code === "ESRCH") rmSync(join(tmpdir(), name), { recursive: true, force: true }); }
  }
};

export type Outcome =
  | { status: "ok"; x: number; y: number; width: number; height: number }
  | { status: "error"; message: string; within?: string[]; hung?: boolean }
  | { status: "empty"; html?: string }
  | { status: "skip" };
/** The components a file declares, for the panel to keep their state through an edit: by name, and by the hooks they call. */
const families = (file: string, code: string) => {
  const names = new Set([...code.matchAll(/^(?:export\s+(?:default\s+)?)?(?:async\s+)?(?:const|let|var|function|class)\s+([A-Z][\w$]*)/gm)].map((m) => m[1]!));
  const hooks = [...code.matchAll(/\buse[A-Z]\w*(?=\s*[<(])(?:(?<=useState|useReducer)[^\n]{0,80})?/g)].map((m) => m[0]).join();
  return names.size ? `\n;window.__family?.(${JSON.stringify(file)}, ${JSON.stringify(hooks)}, { ${[...names].map((n) => `${n}: typeof ${n} === "undefined" ? 0 : ${n}`).join(", ")} });` : "";
};
export type Options = { dir: string; tools?: string; /** Sample data from a small language model, fetched into the folder for tools. */ mock?: boolean; say?: (...words: unknown[]) => void };

export class Host {
  readonly dir: string;
  readonly config: Promise<Config>;
  /** Buffers that differ from their files. */
  readonly overlays = new Map<string, string>();
  /** What every component misses: a global style, the wrapper. */
  problems: { what: string; why: string }[] = [];
  /** Why there is no type checker, if so. */
  untyped?: string;
  /** What was served with; set once started. */
  served = { kind: "", dropped: [] as string[], styles: [] as string[] };
  private tools?: string;
  private say: (...words: unknown[]) => void;
  private scratch = mkdtempSync(join(tmpdir(), SCRATCH + process.pid + "-"));
  private browser: Browser;
  private worker: Worker;
  private asks = new Map<number, (c: Component[] | undefined) => void>();
  private typed = new Map<string, Promise<Component[] | undefined>>();
  private count = 0;
  private urls = new Map<string, string>();
  private modules = new Map<string, string>();
  private globals: { what: string; name: string; url: string; target: string }[] = [];
  private server: any;
  private address = "";
  private root = "";
  /** What is added to a file to run what its usages say, by number. */
  private tails: string[] = [];
  private kept?: string;
  private keptAs = "";
  private keeping?: NodeJS.Timeout;
  private missing = new WeakMap<Page, string[]>();

  readonly mock?: Mock;

  constructor({ dir, tools, mock, say = () => {} }: Options) {
    this.dir = dir = resolve(dir);
    this.say = say;
    this.tools = tools;
    if (mock && tools) { this.mock = new Mock(tools, this.scratch, say); this.mock.ready(); }
    // The project's configs and plugins look for their files from here.
    process.chdir(dir);
    // Rolldown's allocator keeps what bundling took unless told to give it back.
    process.env.MIMALLOC_PURGE_DELAY = "0";
    this.config = loadConfig(dir).catch((e) => { throw new Error(`${FOLDER}/config.ts does not load: ${e.message}`); });
    this.config.catch(() => {});
    this.browser = new Browser(join(this.scratch, "chrome"));
    this.browser.onGone = () => this.onGone(this.browser.gone!);
    this.worker = new Worker(new URL(import.meta.url.endsWith(".ts") ? "./types-worker.ts" : "./types-worker.js", import.meta.url), { workerData: { dir, tools } });
    this.worker.on("message", (m) => {
      if (m.say) return say(m.say);
      if (m.problem) say("types: " + (this.untyped = m.problem));
      this.asks.get(m.id)?.(m.components);
      this.asks.delete(m.id);
    });
    this.worker.on("error", (e) => { say("types: " + e); for (const done of this.asks.values()) done(undefined); this.asks.clear(); });
    process.on("exit", () => {
      this.browser.kill();
      // A moment later: Chrome writes to its profile until it is gone.
      spawn(process.execPath, ["-e", "setTimeout(() => fs.rmSync(process.argv[1], { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }), 500)", this.scratch],
        { cwd: tmpdir(), detached: true, windowsHide: true, stdio: "ignore", env: { ...process.env, ELECTRON_RUN_AS_NODE: "1" } }).unref();
    });
  }

  /** Serves the project. entries: files whose dependencies are bundled at once; what others import is found when they show. */
  async start(entries: string[], { watch = false, sources = entries } = {}) {
    const config = await this.config;
    const { vite, kind, dropped, config: base } = await viteOf(this.dir, config, sources.map((f) => relative(this.dir, f)), this.tools, this.say);
    this.say("vite config");
    setTimeout(() => { try { sweep(); } catch {} }, 5000).unref();
    this.root = resolve(this.dir, base.root ?? ".");
    const at = (name: string) => join(this.dir, FOLDER, name), own = ["config.ts", "setup.ts", "wrapper.tsx"].map(at);
    const styles = config.css?.map((f) => (f.startsWith(".") || existsSync(join(this.dir, f)) ? resolve(this.dir, f) : f)) ?? globalStyles(this.dir);
    const add = (what: string, name: string, target: string, code = "import " + JSON.stringify(target) + ";") => {
      const url = PRE + "g" + this.globals.length + ".js";
      this.modules.set(url, code);
      this.globals.push({ what, name, url, target });
    };
    for (const f of styles) add("style", isAbsolute(f) ? relative(this.dir, f) : f, f);
    if (existsSync(at("setup.ts"))) add("setup", FOLDER + "/setup.ts", at("setup.ts"));
    if (existsSync(at("wrapper.tsx"))) add("wrapper", FOLDER + "/wrapper.tsx", at("wrapper.tsx"), "export { default } from " + JSON.stringify(at("wrapper.tsx")) + ";");
    if (this.tools) {
      // From as deep a folder: Vite notes where the packages are from there. It looks itself whether the lockfile or the config changed.
      this.kept = join(this.tools, KEPT + createHash("sha256").update([this.dir, tmpdir(), vite.version].join("\n")).digest("hex").slice(0, 16));
      await cp(this.kept, join(this.scratch, "vite/deps"), { recursive: true }).then(() => { this.keptAs = this.bundled(); }, () => {});
    }
    this.served = { kind, dropped, styles: this.globals.filter((g) => g.what === "style").map((g) => g.name) };
    this.server = await vite.createServer(vite.mergeConfig(base, {
      configFile: false, root: this.root, base: "/", mode: "development", cacheDir: join(this.scratch, "vite"), logLevel: "silent", clearScreen: false, appType: "custom",
      server: { host: "127.0.0.1", port: await freePort(), strictPort: false, hmr: false, ...(!watch && { watch: null }) },
      // With what the setup imports: found later, it would have Vite bundle a second time.
      optimizeDeps: { entries: [...entries, ...entries.map((f) => this.fixtureOf(f)), at("setup.ts"), at("wrapper.tsx")].filter((f) => f !== undefined && existsSync(f)).map((f) => literal(f!)), include: ["react", "react-dom", "react-dom/client"] },
      plugins: [this.plugin(watch)],
    })).catch((e: Error) => { throw new Error("Vite does not start: " + e.message); });
    await this.server.listen();
    this.address = "http://127.0.0.1:" + this.server.httpServer.address().port;
    this.say("vite");    if (watch) this.server.watcher.add(join(this.dir, FOLDER));
    if (watch) for (const event of ["change", "add", "unlink"]) this.server.watcher.on(event, (at: string) => { const f = slash(at); this.overlays.delete(f); this.changed(f, event); this.onChange(f); if (own.some((o) => f === o)) this.onSetup(); });
  }
  private bundled() { try { return readFileSync(join(this.scratch, "vite/deps/_metadata.json"), "utf8"); } catch { return ""; } }
  /** Keeps the bundled dependencies for the next process, once there was nothing new for a while. */
  keep() {
    clearTimeout(this.keeping);
    this.keeping = setTimeout(async () => {
      const now = this.bundled(), { kept } = this;
      if (!kept || !now || now === this.keptAs) return;
      const partial = join(this.tools!, "partial-" + KEPT + process.pid);
      try {
        await cp(join(this.scratch, "vite/deps"), partial, { recursive: true, filter: (f) => !f.endsWith(".map") });
        if (now !== this.bundled()) throw new Error("bundled anew meanwhile");
        await rm(kept, { recursive: true, force: true });
        await rename(partial, kept);
        this.keptAs = now;
        this.say("dependencies kept");
        for (const f of readdirSync(this.tools!)) {
          const old = join(this.tools!, f);
          if (f.startsWith(KEPT) && Date.now() - statSync(old).mtimeMs > 30 * 86400e3) await rm(old, { recursive: true, force: true });
        }
      } catch { await rm(partial, { recursive: true, force: true }).catch(() => {}); }
    }, 3000).unref();
  }
  /** A file changed on disk. */
  onChange = (_file: string) => {};
  /** What is read at the start changed: only a new Host has it. */
  onSetup = () => {};
  /** Chrome ended: nothing can be shown any more. */
  onGone = (_why: Error) => {};

  private html(live: boolean) {
    const on = attributes(this.dir);
    return `<!doctype html><html ${on.html}><head><meta charset="utf-8"><style>#stage{width:fit-content;max-width:calc(100vw - 48px);margin:24px}</style><script>
window.process ??= { env: { NODE_ENV: "development" } }; window.global ??= window;
window.$RefreshReg$ = () => {}; window.$RefreshSig$ = () => (type) => type; window.__vite_plugin_react_preamble_installed__ = true;
window.WebSocket = class extends EventTarget { static CONNECTING=0; static OPEN=1; static CLOSING=2; static CLOSED=3; readyState=0; send(){} close(){} };
window.EventSource = class extends EventTarget { readyState=0; close(){} };
window.alert = window.confirm = window.prompt = window.open = () => null;
window.__globals = ${JSON.stringify(this.globals.map((g) => [g.what, g.url]))};
</script></head><body ${on.body}><div id="stage"></div>${live ? `<script type="module" src="${PRE}refresh.js"></script>` : ""}<script type="module" src="${PRE}page.js"></script></body></html>`;
  }
  private plugin(live: boolean) {
    return {
      name: "schaukasten", enforce: "pre",
      resolveId: (id: string) => (id.startsWith(PRE) ? id.split("?")[0] : undefined),
      load: (id: string) => {
        const path = id.split("?")[0]!;
        if (path === PRE + "page.js") return readFileSync(join(ASSETS, "page.js"), "utf8");
        // React's own, for the panel alone: before React DOM, which looks for it when it starts.
        if (path === PRE + "refresh.js") return 'const exports = {}, process = { env: { NODE_ENV: "development" } };\n' + readFileSync(join(ASSETS, "refresh.js"), "utf8")
          + '\nexports.injectIntoGlobalHook(window);\nwindow.__refresh = exports.performReactRefresh;\nwindow.__family = (file, hooks, types) => { for (const [name, type] of Object.entries(types)) if (exports.isLikelyComponentType(type)) { exports.register(type, file + " " + name); exports.setSignature(type, hooks); } };';
        const tail = /[?&]schaukasten=(\d+)/.exec(id)?.[1];
        if (tail) return this.sourceOf(slash(path)) + this.tails[Number(tail)];
        return this.modules.get(path) ?? (id.includes("?raw") ? undefined : this.overlays.get(slash(path)));
      },
      transform: (code: string, id: string) => {
        if (!live || !/\.[jt]sx$/.test(id) || id.includes("node_modules") || id.startsWith(PRE)) return;
        const more = families(id, code);
        return more ? { code: code + more, map: null } : undefined;
      },
      configureServer: (s: any) => {
        s.middlewares.use((req: any, res: any, next: any) => {
          if (req.url !== PRE && req.url !== PRE + "live") return next();
          res.setHeader("content-type", "text/html");
          // Nothing but the project: no server on this machine either. Only VS Code may frame it.
          res.setHeader("content-security-policy", "default-src 'self' data: blob: 'unsafe-inline' 'unsafe-eval'; form-action 'none'; frame-ancestors vscode-webview: vscode-file: https://*.vscode-cdn.net");
          res.end(this.html(req.url !== PRE));
        });
      },
    };
  }

  // ---- sources
  sourceOf(file: string) { return this.overlays.get(file) ?? readFileSync(file, "utf8"); }
  typesOf(file: string) {
    let got = this.typed.get(file);
    if (!got) this.typed.set(file, (got = new Promise((done) => { this.asks.set(++this.count, done); this.worker.postMessage({ id: this.count, file }); })));
    return got;
  }
  /** Takes the unsaved buffers, by path. One no longer among them was saved or undone. The last newline does not count:
   *  some editors leave it out. */
  edited(now: Record<string, string> = {}) {
    const files = new Set([...this.overlays.keys(), ...Object.keys(now)].filter((f) => {
      const text = now[f];
      if (text === undefined) return this.overlays.delete(f);
      if (text.trimEnd() === this.sourceOf(f).trimEnd()) return false;
      this.overlays.set(f, text);
      return true;
    }));
    for (const f of files) this.changed(f);
    return files.size > 0;
  }
  private changed(file: string, how = "change") {
    this.stale(file);
    if (!/\.[jt]sx?$/.test(file)) return;
    this.typed.clear();
    this.worker.postMessage({ change: { [{ add: "created", unlink: "deleted" }[how] ?? "changed"]: [file], unsaved: Object.fromEntries(this.overlays) } });
    for (const g of this.globals) if (g.what === "style") this.stale(g.target);
  }
  private stale(file: string) {
    const graph = this.server?.moduleGraph;
    for (const m of graph?.getModulesByFile(file) ?? []) graph.invalidateModule(m, new Set(), Date.now(), true);
  }
  private stamped(url: string) {
    let at = 0;
    for (const m of this.server.moduleGraph.getModulesByFile(url) ?? []) at = Math.max(at, m.lastHMRTimestamp);
    return at ? url + "?t=" + at : url;
  }
  fixtureOf(file: string) {
    const at = join(this.dir, FOLDER, "fixtures", relative(this.dir, file).replaceAll("../", "__/"));
    return existsSync(at) ? at : undefined;
  }

  // ---- pages
  async page(old?: Page) {
    old?.close();
    const page = await this.browser.page(VIEW.width, VIEW.height);
    this.missing.set(page, []);
    page.on["Network.responseReceived"] = (p) => { if (p.response.status >= 400) this.missing.get(page)!.push(p.response.url); };
    await this.reload(page);
    return page;
  }
  async reload(page: Page) {
    const ready = new Promise<string>((done) => { page.on["Runtime.bindingCalled"] = (p) => done(p.payload); });
    await page.send("Page.navigate", { url: this.address + PRE });
    const problems: [string, string, string][] = JSON.parse(await within(ready, 60_000, "the preview page does not load"));
    this.problems = await Promise.all(problems.map(async ([, message, url]) => {
      const g = this.globals.find((g) => g.url === url)!;
      const failure = (at: string) => this.server.transformRequest(at).then(() => undefined, (e: Error) => e.message);
      return { what: g.name, why: this.tidy((await failure(url)) ?? (isAbsolute(g.target) ? await failure(served(g.target)) : undefined) ?? message) };
    }));
  }
  private tidy(text: string) {
    // Colors for a terminal: the compiler writes them when the environment asks for them.
    text = text.replace(/\x1b\[[\d;]*m/g, "");
    // What a transform says over many lines, drawn: its first reason and where.
    const [, rolldown, at] = /^Transform failed[^\n]*\n+\[\w+\] (?:Error: )?([^\n]+)\n[^\n[]*\[ (\S+:\d+:\d+) \]/.exec(text) ?? [];
    const [, where, esbuild] = /^Transform failed[^\n]*\n+(\S+:\d+:\d+): ERROR: ([^\n]+)/.exec(text) ?? [];
    if (rolldown || esbuild) text = `${rolldown ?? esbuild} (${at ?? where})`;
    return text.replaceAll(this.address, "").replaceAll(this.root + "/", "").slice(0, 600);
  }
  /** Why a module did not load: what Vite says about the one it could not serve. */
  private async reason(page: Page, message: string) {
    if (/dynamically imported module|Outdated/.test(message))
      for (const url of this.missing.get(page)!.slice().reverse()) {
        const why = await this.server.transformRequest(url.slice(this.address.length).replace(/[?&]t=\d+/, "")).then(() => undefined, (e: Error) => e.message);
        if (why) return why as string;
      }
    return message;
  }

  /** The module that says what the props of a usage are, run where it is written. */
  private values({ code, from }: Usage) {
    // An app's start is not run, nor a test.
    if (!code || !from || /\b(?:createRoot|hydrateRoot)\s*\(/.test(this.sourceOf(from)) || /\.(?:test|spec)\./.test(from)) return;
    // Hooks say what they start with.
    const hooks = "const useState = (v) => [typeof v === 'function' ? v() : v, () => {}], useMemo = (f) => f(), useCallback = (f) => f, useRef = (current) => ({ current });";
    const tail = "\n;export const __usage = (() => { " + hooks + " return {" + Object.entries(code).map(([name, c]) => JSON.stringify(name) + ": () => " + c).join(",\n") + "}; })();\n";
    let n = this.tails.indexOf(tail);
    if (n < 0) n = this.tails.push(tail) - 1;
    const url = PRE + "u" + n + "-" + createHash("sha256").update(from).digest("hex").slice(0, 8) + ".js";
    this.modules.set(url, "export { __usage } from " + JSON.stringify(from + "?schaukasten=" + n) + ";");
    return this.stamped(url);
  }
  /** What a page is asked to show. */
  private async asked({ file, name, usage }: Found, label = name) {
    const source = this.sourceOf(file), fixture = this.fixtureOf(file);
    let url = this.urls.get(file);
    if (!url) this.urls.set(file, (url = PRE + "c" + this.urls.size + ".js"));
    const code = "import * as M from " + JSON.stringify(file) + ";\nexport { M };\n"
      + (fixture ? "import * as F from " + JSON.stringify(fixture) + ";\nexport { F };" : "export const F = undefined;");
    if (this.modules.has(url) && this.modules.get(url) !== code) this.stale(url); // a fixture came or went
    this.modules.set(url, code);
    this.keep();
    const component = (await this.typesOf(file))?.find((c) => c.name === name);
    // A string the source compares with literals takes one of them.
    for (const p of component?.props ?? [])
      if (p.recipe.k === "str" && !p.choices) {
        const choices = [...source.matchAll(new RegExp("\\b" + p.name + "\\s*={2,3}\\s*[\"']([^\"']+)[\"']", "g"))].map((m) => m[1]!);
        if (choices.length) p.choices = [...new Set(choices)];
      }
    if (label === "default") label = [...exportsOf(source)].find(([, as]) => as === "default")?.[0] ?? label;
    const mock = component && (usage || !fixture) ? await this.mock?.of(label, component) : undefined;
    return {
      file, url: this.stamped(url), name, label, usage, mock, values: usage && this.values(usage), component,
      styles: this.globals.filter((g) => g.what === "style").map((g) => this.stamped(g.url)).filter((u) => u.includes("?t=")),
      play: /from "(motion|framer-motion)/.test(source) && /\banimate\(/.test(source) && /onClick/.test(source),
    };
  }
  /** For a page in an editor's own frame: its address, and what to post to it. */
  async live(found: Found) { return { address: this.address + PRE + "live", ask: await this.asked(found) }; }

  /** Renders a component on a page and says where it is. */
  async show(page: Page, found: Found, label?: string): Promise<Outcome> {
    const ask = await this.asked(found, label);
    this.missing.get(page)!.length = 0;
    try {
      return this.cleaned(await within(page.call("window.__show", ask), LIMIT, "it hangs: no answer in 12 s"));
    } catch (e) {
      const message = String((e as Error).message).replace(/^\w*Error: /, "").split("\n    at ")[0]!;
      return { status: "error", message: this.tidy(await this.reason(page, message)), hung: message.startsWith("it hangs") };
    }
  }
  private cleaned(o: Outcome): Outcome { return o.status === "error" ? { ...o, message: this.tidy(o.message) } : o; }

  /** A PNG, or a WebP of the quality given. */
  async shoot(page: Page, clip: { x: number; y: number; width: number; height: number }, scale = 1, quality?: number) {
    const { data } = await page.send("Page.captureScreenshot", { ...(quality ? { format: "webp", quality } : { format: "png", optimizeForSpeed: true }), clip: { ...clip, width: Math.max(1, clip.width), height: Math.max(1, clip.height), scale } });
    return data as string;
  }
  /** A picture of a page of its own, whole. */
  async picture(html: string, width: number) {
    const page = await this.browser.page(width, 1000);
    const { frameTree } = await page.send("Page.getFrameTree");
    await page.send("Page.setDocumentContent", { frameId: frameTree.frame.id, html });
    const height = await page.call("(async () => { await Promise.all([...document.images].map((i) => i.decode().catch(() => {}))); return document.documentElement.scrollHeight; })", 0);
    const { data } = await page.send("Page.captureScreenshot", { format: "png", captureBeyondViewport: true, clip: { x: 0, y: 0, width, height, scale: 1 } });
    page.close();
    return Buffer.from(data, "base64");
  }
}

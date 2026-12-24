// What a project is: its Vite, its config without what a preview must not run, its global styles, its components.
import { execFileSync } from "node:child_process";
import { existsSync, globSync, realpathSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join, resolve, slash } from "./path.ts";
import { pathToFileURL } from "node:url";
import { fetched } from "./fetch.ts";
import { VITE } from "./fetched.ts";
import { nextShims, paths, typeExports, unbuilt } from "./plugins.ts";
import { aliased, read, resolveFrom, upwards } from "./tsconfig.ts";

/** The folder in a project with what its previews need. */
export const FOLDER = ".schaukasten";

/** .schaukasten/config.ts */
export type Config = {
  /** Globs of the files with components, from the package; everything by default. */
  include?: string[];
  exclude?: string[];
  /** Global stylesheets, instead of the ones found from the entry. */
  css?: string[];
  /** Merged over the project's Vite config, last. */
  vite?: Record<string, unknown>;
  /** Names (or parts of them) of the project's Vite plugins to leave out. */
  dropPlugins?: string[];
};

export const loadConfig = async (dir: string): Promise<Config> => {
  const file = join(dir, FOLDER, "config.ts");
  return existsSync(file) ? (await import(pathToFileURL(file).href)).default ?? {} : {};
};

/** The app's first module: what index.html loads, or where the frameworks have it. */
export const entryOf = (dir: string) => {
  const script = [...read(join(dir, "index.html")).matchAll(/<script\b[^>]*\bsrc=["']([^"']+)["']/g)].map((m) => join(dir, m[1]!)).findLast((f) => existsSync(f) && !f.includes("node_modules"));
  return script ?? ["src/main", "src/index", "src/app/layout", "app/layout", "app/root", "src/root", "src/pages/_app", "pages/_app", "app/index", "src/App", "index"]
    .map((f) => resolveFrom(dir, f)).find((f) => f && /\.[jt]sx?$/.test(f));
};

const styles = (file: string, depth: number, seen = new Set<string>()): string[] => {
  if (seen.has(file)) return [];
  seen.add(file);
  const found: string[] = [];
  for (const m of read(file).matchAll(/^\s*import\s+(?:([^"';]*?)\s+from\s+)?["']([^"']+)["']/gm)) {
    const [, names, from] = m;
    if (/\.(css|scss|sass|less|styl)(\?.*)?$/.test(from!)) { if (!names || /\?url$/.test(from!)) { const plain = from!.split("?")[0]!; found.push(plain.startsWith(".") ? resolve(dirname(file), plain) : aliased(file, plain) ?? plain); } }
    else if (depth) {
      const next = from!.startsWith(".") ? resolveFrom(dirname(file), from!) : aliased(file, from!);
      if (next && /\.[jt]sx?$/.test(next)) found.push(...styles(next, depth - 1, seen));
    }
  }
  return [...new Set(found)];
};
export const globalStyles = (dir: string) => { const entry = entryOf(dir); return entry ? styles(entry, 2) : []; };

/** The attributes the app's own page has on html and body: a theme's class, a dir. */
export const attributes = (dir: string) => {
  const html = read(join(dir, "index.html"));
  const of = (tag: string) => (new RegExp("<" + tag + "\\b([^>]*)>", "i").exec(html)?.[1] ?? "").replace(/\son\w+=("[^"]*"|'[^']*')/g, "").replace(/%[A-Z_]+%/g, "");
  return { html: of("html"), body: of("body") };
};

export const files = (dir: string, config: Config) => {
  let all: string[];
  if (config.include) all = globSync(config.include, { cwd: dir });
  else
    try { all = execFileSync("git", ["ls-files", "--", "*.tsx", "*.jsx"], { cwd: dir, encoding: "utf8", maxBuffer: 1 << 28, windowsHide: true, stdio: ["ignore", "pipe", "ignore"] }).split("\n"); }
    catch { all = globSync("**/*.{tsx,jsx}", { cwd: dir, exclude: (f) => /node_modules|dist|build/.test(String(f)) }); }
  const excluded = new Set(config.exclude ? globSync(config.exclude, { cwd: dir }).map(slash) : []);
  const entry = entryOf(dir);
  return [...new Set(all.map(slash))].filter((f) => /\.[jt]sx$/.test(f) && !excluded.has(f)
    && !/(^|\/)(node_modules|__tests__|__mocks__|__stories__|tests?|e2e|cypress|playwright|\.schaukasten|\.storybook|scripts|dist)\//.test(f)
    && !/\.(test|spec|stories|story|gen|d)\.[jt]sx$/.test(f) && join(dir, f) !== entry && existsSync(join(dir, f))).sort();
};

const DROP = /pwa|checker|sitemap|html|ejs|istanbul|devtools|sentry|visualizer|stats|bundle-?analy|^react-router|router-generator|tanstack.*(router|start)|nitro|cloudflare|wrangler|inspect|codecov|mkcert|basic-ssl|compression|webfont|legacy/i;
const flat = async (plugins: any): Promise<any[]> => {
  const got = await plugins;
  if (Array.isArray(got)) return (await Promise.all(got.map(flat))).flat();
  return got ? [got] : [];
};

/** A package's module build: require would find the CommonJS one Vite 5 still has. */
const esm = (require: NodeJS.Require, name: string) => {
  const manifest = require.resolve.paths(name)!.map((p) => join(p, name, "package.json")).find((f) => existsSync(f));
  if (!manifest) throw new Error("no " + name);
  const pick = (e: any): string | undefined => typeof e === "string" ? e : e && (pick(e.import) ?? pick(e.node) ?? pick(e.default));
  const { exports, module, main } = JSON.parse(read(manifest));
  return join(dirname(manifest), pick(exports?.["."] ?? exports) ?? module ?? main);
};

/** Why a vite.config does not load, and what to do if it needs something of the workspace that is not built. */
const whyConfig = (message: string) => {
  const first = message.split("\n")[0]!;
  const [, home, name] = /Cannot find (?:module|package) '([^']*[\\/]node_modules[\\/]((?:@[^\\/]+[\\/])?[^\\/']+))/.exec(first) ?? [];
  const mine = home && existsSync(home) && !realpathSync(home).includes("node_modules");
  return mine ? `vite.config needs ${slash(name!)}, a package of this workspace that is not built: build it first` : "vite.config does not load: " + first;
};

/** Vite and the config to serve the project with. */
export const viteOf = async (dir: string, config: Config, sources: string[], tools?: string, say?: (text: string) => void) => {
  const viteFrom = async (at: string) => import(pathToFileURL(esm(createRequire(join(at, "package.json")), "vite")).href);
  const file = ["ts", "mts", "js", "mjs", "cts", "cjs"].map((e) => join(dir, "vite.config." + e)).find((f) => existsSync(f));
  let vite: any, kind = "";
  if (file) {
    const require = createRequire(join(dir, "package.json"));
    for (const name of ["vite", "vite-plus"]) {
      try { vite = await import(pathToFileURL(esm(require, name)).href); } catch { continue; }
      if (vite.createServer) { kind = name + " " + vite.version; break; }
    }
    if (!vite?.createServer) throw new Error("vite.config found, but vite is not installed in " + dir + ": install the project's dependencies first");
  } else {
    // One installed in the workspace fits its other tools (an old sass, say).
    try { vite = await viteFrom(dir); } catch {}
    const theirs = !!vite?.createServer;
    if (!theirs) vite = await viteFrom(import.meta.dirname).catch(async (e) => { if (!tools) throw e; return viteFrom(await fetched("Vite", VITE, tools, say)); });
    kind = "no vite.config, so plain Vite " + vite.version + (theirs ? " of the workspace" : " that Schaukasten brings");
  }
  let own: any = {};
  let dropped: string[] = [];
  if (file) {
    const loaded = await vite.loadConfigFromFile({ command: "serve", mode: "development" }, file, dir, "silent").catch((e: Error) => { throw new Error(whyConfig(e.message)); });
    own = loaded?.config ?? {};
    const all = await flat(own.plugins);
    const out = (p: any) => DROP.test(p.name ?? "") || config.dropPlugins?.some((d) => p.name?.includes(d)) || p.apply === "build";
    dropped = [...new Set(all.filter((p) => out(p) && p.apply !== "build").map((p) => p.name))];
    own = { ...own, plugins: all.filter((p) => !out(p)) };
    const { fs, ...rest } = own.server ?? {};
    own.server = { ...(rest.origin && {}), fs: { ...fs, strict: false } };
    delete own.ssr; delete own.environments; delete own.preview; delete own.run; delete own.test; delete own.build?.rollupOptions; delete own.build?.rolldownOptions;
  } else {
    const next = existsSync(join(dir, "next.config.js")) || existsSync(join(dir, "next.config.mjs")) || existsSync(join(dir, "next.config.ts"));
    if (next) kind = "Next.js, served by plain Vite " + vite.version + " with next/* replaced";
    own = { plugins: [paths(), ...(next ? [nextShims(dir, sources)] : [])], resolve: { dedupe: ["react", "react-dom"] } };
  }
  own.plugins = [unbuilt(), typeExports(), ...own.plugins];
  const tsconfig = upwards(dir, "tsconfig.json");
  const source = /"jsxImportSource"\s*:\s*"([^"]+)"/.exec(tsconfig ? read(tsconfig) : "")?.[1];
  // Without a React plugin Vite's own transform turns JSX into calls.
  if (!own.plugins?.some((p: any) => /^vite:react/.test(p.name ?? "")))
    own = vite.mergeConfig(own, Number(vite.version.split(".")[0]) >= 8
      ? { oxc: { jsx: { runtime: "automatic", ...(source && { importSource: source }) } } }
      : { esbuild: { jsx: "automatic", ...(source && { jsxImportSource: source }) } });
  return { vite, kind, dropped, config: config.vite ? vite.mergeConfig(own, config.vite) : own };
};


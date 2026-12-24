// What Vite needs for projects that are not made for it.
import { existsSync, realpathSync } from "node:fs";
import { dirname, isAbsolute, join } from "./path.ts";
import { aliased, read, resolveFrom, upwards } from "./tsconfig.ts";

export const paths = () => ({
  name: "schaukasten-tsconfig-paths", enforce: "pre",
  resolveId(id: string, importer?: string) {
    if (!importer || /^[./\0]/.test(id) || importer.includes("node_modules") || !existsSync(importer.split("?")[0]!)) return;
    return aliased(importer.split("?")[0]!, id);
  },
});
/** `export { T } from "./types"` of a type, without `type`: tsc and Babel's preset drop it, a transform of one file cannot know. */
export const typeExports = () => ({
  name: "schaukasten-type-exports", enforce: "pre",
  transform(code: string, id: string) {
    const file = id.split("?")[0]!;
    if (!/\.tsx?$/.test(file) || file.includes("node_modules") || !/^export\s*\{[^}]*\}\s*from/m.test(code)) return;
    return { map: null, code: code.replace(/^export\s*\{([^}]*)\}\s*from\s*(["'])(\.[^"']*)\2/gm, (all, names: string, quote, from) => {
      const at = resolveFrom(dirname(file), from);
      const source = at && /\.tsx?$/.test(at) ? read(at) : "";
      if (!source) return all;
      const kept = names.replace(/\/\/.*|\/\*[\s\S]*?\*\//g, "").split(",").map((n) => n.trim()).filter((n) => {
        const name = n.split(/\s+as\s+/)[0]!;
        return n && !(new RegExp("^export\\s+(declare\\s+)?(type|interface)\\s+" + name.replace("$", "\\$") + "\\b", "m").test(source)
          && !new RegExp("^export\\s+(const|let|var|function|class|enum|abstract)\\s+" + name.replace("$", "\\$") + "\\b", "m").test(source));
      });
      return "export { " + kept.join(", ") + " } from " + quote + from + quote;
    }) };
  },
});

const target = (e: any): string | undefined => typeof e === "string" ? e : e && (target(e.development) ?? target(e.import) ?? target(e.module) ?? target(e.browser) ?? target(e.default));
/** A workspace's own package that is not built: its source instead of the dist its package.json names. */
export const unbuilt = () => ({
  name: "schaukasten-unbuilt", enforce: "pre",
  resolveId(id: string, importer?: string) {
    const [, name, rest] = /^(?!\.)((?:@[\w.-]+\/)?[\w.-]+)(\/[^?]*)?(?:\?.*)?$/.exec(id) ?? [];
    if (!name || !importer || !isAbsolute(importer)) return;
    const manifest = upwards(dirname(importer.split("?")[0]!), join("node_modules", name, "package.json"));
    const home = manifest && dirname(realpathSync(manifest));
    if (!home || home.includes("node_modules")) return;
    const { exports, module, main } = JSON.parse(read(manifest));
    const sub = "." + (rest ?? "");
    let to = rest ? target(exports?.[sub]) : target(exports?.["."] ?? (typeof exports === "string" || exports?.import ? exports : undefined)) ?? module ?? main;
    if (!to && rest) for (const [pattern, value] of Object.entries(exports ?? {})) {
      const [before, after] = pattern.split("*") as [string, string?];
      if (after !== undefined && sub.startsWith(before) && sub.endsWith(after)) { to = target(value)?.replaceAll("*", () => sub.slice(before.length, sub.length - after.length)); break; }
    }
    if (to && existsSync(join(home, to))) return;
    const direct = rest && resolveFrom(join(home, "src"), rest.slice(1).replace(/\.js$/, ""));
    if (direct) return direct;
    const bare = (to ?? sub).replace(/\.(d\.ts|[cm]?js|jsx|css)$/, "").split("/").filter((p: string) => p !== ".");
    for (let i = 0; i < Math.max(1, bare.length); i++)
      for (const from of ["src", "."]) {
        const at = resolveFrom(join(home, from), bare.slice(i).join("/") || "index");
        if (at && !at.includes("/dist/")) return at;
      }
    return resolveFrom(join(home, "src"), (rest ?? "/index").slice(1));
  },
});

const NEXT = join(import.meta.dirname, "../assets/next");
export const nextShims = (dir: string, sources: string[]) => {
  const fonts = new Set<string>();
  for (const f of sources) for (const m of read(join(dir, f)).matchAll(/import\s*\{([^}]*)\}\s*from\s*["']next\/font\/google["']/g)) for (const n of m[1]!.split(",")) if (n.trim()) fonts.add(n.trim().split(/\s+as\s+/)[0]!);
  const shims: Record<string, string> = { link: "link", image: "image", "legacy/image": "image", navigation: "navigation", router: "router", dynamic: "dynamic", head: "none", script: "none" };
  const font = 'const font = () => ({ className: "", variable: "", style: { fontFamily: "sans-serif" } });\nexport default font;\n';
  return {
    name: "schaukasten-next", enforce: "pre",
    resolveId(id: string) {
      const name = /^next\/(.+?)(\.js)?$/.exec(id)?.[1];
      if (!name) return;
      if (name.startsWith("font/")) return "\0next-" + name.replace("/", "-");
      if (shims[name]) return join(NEXT, shims[name] + ".js");
    },
    load(id: string) {
      if (id === "\0next-font-local") return font;
      if (id === "\0next-font-google") return font + [...fonts].map((n) => "export const " + n + " = font;").join("\n");
    },
  };
};


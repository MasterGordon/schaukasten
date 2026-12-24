// Files and what their tsconfig says about imports.
import { existsSync, globSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";

export const read = (file: string) => { try { return readFileSync(file, "utf8"); } catch { return ""; } };
const EXT = ["", ".tsx", ".ts", ".jsx", ".js", "/index.tsx", "/index.ts"];
export const resolveFrom = (from: string, to: string) => EXT.map((e) => join(from, to) + e).find((f) => /\.\w+$/.test(f) && existsSync(f) && !f.endsWith("/"));

export const upwards = (from: string, name: string) => {
  for (let dir = from; ; dir = dirname(dir)) {
    if (existsSync(join(dir, name))) return join(dir, name);
    if (dir === dirname(dir)) return;
  }
};

/** A tsconfig's paths and baseUrl, its own or from what it extends. */
const mapped = (file: string): { base: string; paths: Record<string, string[]>; baseUrl?: string } | undefined => {
  let own: any;
  // Comments and trailing commas, but not the // or /* inside a string.
  try { own = JSON.parse(read(file).replace(/("(?:[^"\\]|\\.)*")|\/\/.*|\/\*[\s\S]*?\*\//g, "$1").replace(/("(?:[^"\\]|\\.)*")|,(\s*[}\]])/g, (_, s, end) => s ?? end)); } catch { return; }
  const { paths, baseUrl } = own.compilerOptions ?? {};
  if (paths || baseUrl) return { base: resolve(dirname(file), baseUrl ?? "."), paths: paths ?? {}, ...(baseUrl && { baseUrl }) };
  for (const from of [own.extends ?? []].flat().reverse()) {
    const at = from.startsWith(".") ? resolve(dirname(file), from) : "";
    const got = at && mapped(existsSync(at) && at.endsWith(".json") ? at : at + ".json");
    if (got) return got;
  }
};
const known = new Map<string, ReturnType<typeof mapped>>();
/** The file an import names through the tsconfig's paths. */
export function aliased(importer: string, id: string) {
      const config = upwards(dirname(importer), "tsconfig.json");
      if (!config) return;
      if (!known.has(config)) known.set(config, ["tsconfig.json", "tsconfig.app.json"].map((f) => mapped(join(dirname(config), f))).find((m) => m));
      const map = known.get(config);
      if (!map) return;
      for (const [pattern, targets] of Object.entries(map.paths)) {
        const [before, after] = pattern.split("*") as [string, string?];
        if (after === undefined ? id !== before : !(id.startsWith(before) && id.endsWith(after))) continue;
        for (const t of targets) {
          const at = resolveFrom(map.base, t.replace("*", () => id.slice(before.length, id.length - (after?.length ?? 0))));
          if (at) return at;
        }
      }
      if (map.baseUrl) return resolveFrom(map.base, id);
}
/** The tsconfigs that may cover a file, nearest first. */
export const tsconfigsOf = (file: string) => {
  const found: string[] = [];
  for (let dir = dirname(file); dir !== dirname(dir); dir = dirname(dir)) {
    const own = globSync("tsconfig{,.app,.web,.src,.lib,.dev}.json", { cwd: dir }).sort((a, b) => b.length - a.length);
    for (const f of own) found.push(join(dir, f));
    if (own.length || existsSync(join(dir, ".git"))) break;
  }
  return found;
};

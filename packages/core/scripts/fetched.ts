// Writes src/fetched.ts: what the lockfile says Vite and TypeScript consist of. Run it after updating either: pnpm fetched
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { parse } from "yaml";

const root = join(import.meta.dirname, "../../..");
type Entry = { resolution: { integrity: string }; os?: string[]; cpu?: string[]; libc?: string[] };
type Snapshot = { dependencies?: Record<string, string>; optionalDependencies?: Record<string, string> };
export const generate = () => {
  const lock = (parse(readFileSync(join(root, "pnpm-lock.yaml"), "utf8").split(/^---$/m).at(-1)!)) as { importers: Record<string, any>; packages: Record<string, Entry>; snapshots: Record<string, Snapshot> };
  const own = lock.importers["packages/core"].dependencies;
  const closure = (name: string) => {
    const found = new Map<string, string>();
    const add = (name: string, at: string) => {
      const version = at.replace(/\(.*/, "");
      const { os, cpu } = lock.packages[name + "@" + version]!;
      if ((os && !os.some((o) => ["linux", "darwin", "win32"].includes(o))) || (cpu && !cpu.some((c) => ["x64", "arm64"].includes(c)))) return;
      if (found.has(name)) { if (found.get(name) !== version) throw new Error(name + " in two versions"); return; }
      found.set(name, version);
      const { dependencies, optionalDependencies } = lock.snapshots[name + "@" + at]!;
      // What Vite only uses when it is there (its peers) stays out.
      const peers = new Set([...at.matchAll(/\((@?[^@]+)@/g)].map((m) => m[1]!));
      for (const [n, v] of Object.entries({ ...dependencies, ...optionalDependencies })) if (!peers.has(n)) add(n, v);
    };
    add(name, own[name].version);
    return [...found].sort(([a], [b]) => (a < b ? -1 : 1)).map(([name, version]) => {
      const { resolution, os, cpu, libc } = lock.packages[name + "@" + version]!;
      return "  " + JSON.stringify([name, version, resolution.integrity, ...(os || cpu ? [[os?.[0] ?? "", cpu?.[0] ?? "", libc?.[0] ?? ""].join(" ").trimEnd()] : [])]) + ",\n";
    }).join("");
  };
  return `// Written by scripts/fetched.ts from the lockfile.
/** A package's name, version, checksum and, if it is for one only, its platform. */
export type Package = [name: string, version: string, integrity: string, platform?: string];
export const VITE: Package[] = [\n${closure("vite")}];
export const TYPESCRIPT: Package[] = [\n${closure("typescript")}];
`;
};
if (import.meta.main) writeFileSync(join(root, "packages/core/src/fetched.ts"), generate());

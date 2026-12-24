// TypeScript's native checker: the project's, this package's, or one fetched once into a folder the caller names.
import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "./path.ts";
import { promisify } from "node:util";

const VERSION = "7.1.2";
const REGISTRY = "https://registry.npmjs.org/";

/** The module with the synchronous API in the TypeScript that `from` resolves, if it is new enough to have one. */
const syncOf = (from: string) => {
  for (const dir of createRequire(join(from, "package.json")).resolve.paths("typescript") ?? []) {
    const home = join(dir, "typescript");
    if (!existsSync(join(home, "package.json"))) continue;
    const at = JSON.parse(readFileSync(join(home, "package.json"), "utf8")).exports?.["./sync"];
    return typeof at === "string" ? join(home, at) : undefined;
  }
};

const fetchPackage = async (name: string, to: string) => {
  const about: any = await (await fetch(REGISTRY + name.replace("/", "%2f") + "/" + VERSION)).json();
  const response = await fetch(about.dist.tarball);
  if (!response.ok) throw new Error(`${name}: ${response.status}`);
  const archive = Buffer.from(await response.arrayBuffer());
  if ("sha512-" + createHash("sha512").update(archive).digest("base64") !== about.dist.integrity) throw new Error(name + " does not match its checksum");
  mkdirSync(to, { recursive: true });
  writeFileSync(to + ".tgz", archive);
  // Windows, macOS and Linux all have tar.
  await promisify(execFile)("tar", ["-xzf", to + ".tgz", "-C", to, "--strip-components=1"]);
  rmSync(to + ".tgz");
};

export const findTypeScript = async (project: string, tools?: string, say: (text: string) => void = () => {}): Promise<string | undefined> => {
  const found = syncOf(project) ?? syncOf(import.meta.dirname);
  if (found || !tools) return found;
  const home = join(tools, "typescript-" + VERSION);
  if (!existsSync(home)) {
    say("Fetching TypeScript " + VERSION);
    mkdirSync(tools, { recursive: true });
    const partial = mkdtempSync(join(tools, "partial-"));
    try {
      await Promise.all(["typescript", `@typescript/typescript-${process.platform}-${process.arch}`].map((n) => fetchPackage(n, join(partial, "node_modules", n))));
      try { renameSync(partial, home); } catch (e) { if (!existsSync(home)) throw e; }
    } finally { rmSync(partial, { recursive: true, force: true }); }
  }
  return syncOf(home);
};

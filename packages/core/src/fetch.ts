// Packages that are not shipped: fetched once from npm into a folder the caller names, each checked against its checksum.
import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { createWriteStream, existsSync, globSync, mkdirSync, mkdtempSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { pipeline } from "node:stream/promises";
import { promisify } from "node:util";
import type { Package } from "./fetched.ts";
import { join } from "./path.ts";

const REGISTRY = "https://registry.npmjs.org/";

const fetchPackage = async ([name, version, integrity]: Package, to: string) => {
  const response = await fetch(`${REGISTRY}${name}/-/${name.split("/").at(-1)}-${version}.tgz`);
  if (!response.ok) throw new Error(`${name}: ${response.status}`);
  const archive = Buffer.from(await response.arrayBuffer());
  if ("sha512-" + createHash("sha512").update(archive).digest("base64") !== integrity) throw new Error(name + " does not match its checksum");
  mkdirSync(to, { recursive: true });
  writeFileSync(to + ".tgz", archive);
  // Windows, macOS and Linux all have tar.
  await promisify(execFile)("tar", ["-xzf", to + ".tgz", "-C", to, "--strip-components=1"], { windowsHide: true });
  rmSync(to + ".tgz");
};

const here = () => {
  const libc = process.platform !== "linux" ? "" : globSync("/lib/ld-musl-*").length ? "musl" : "glibc";
  return (platform = "") => {
    const [os, cpu, c] = platform.split(" ");
    return (!os || os === process.platform) && (!cpu || cpu === process.arch) && (!c || c === libc);
  };
};

/** A folder of files that are not from npm, each checked against its SHA-256; an archive is unpacked. */
export const downloaded = async (folder: string, files: { url: string; sha256: string }[], tools: string, say: (text: string) => void = () => {}) => {
  const home = join(tools, folder);
  if (existsSync(home)) return home;
  mkdirSync(tools, { recursive: true });
  const partial = mkdtempSync(join(tools, "partial-"));
  try {
    for (const { url, sha256 } of files) {
      const name = url.split("/").at(-1)!, to = join(partial, name), hash = createHash("sha256");
      say("Fetching " + name);
      const response = await fetch(url);
      if (!response.ok || !response.body) throw new Error(`${name}: ${response.status}`);
      await pipeline(response.body, async function* (chunks) { for await (const c of chunks) { hash.update(c); yield c; } }, createWriteStream(to));
      if (hash.digest("hex") !== sha256) throw new Error(name + " does not match its checksum");
      // Windows' tar reads zip files too.
      if (/\.(tar\.gz|zip)$/.test(name)) { await promisify(execFile)("tar", ["-xf", to, "-C", partial], { windowsHide: true }); rmSync(to); }
    }
    try { renameSync(partial, home); } catch (e) { if (!existsSync(home)) throw e; }
  } finally { rmSync(partial, { recursive: true, force: true }); }
  return home;
};

/** The folder whose node_modules has the packages; label is the name of the one they are for. */
export const fetched = async (label: string, packages: Package[], tools: string, say: (text: string) => void = () => {}) => {
  const [name, version] = packages.find(([n]) => n === label.toLowerCase())!;
  const home = join(tools, name + "-" + version);
  if (existsSync(home)) return home;
  say(`Fetching ${label} ${version}`);
  mkdirSync(tools, { recursive: true });
  // Left by a process that was stopped while it fetched.
  for (const f of globSync("partial-*", { cwd: tools })) if (Date.now() - statSync(join(tools, f)).mtimeMs > 3600e3) rmSync(join(tools, f), { recursive: true, force: true });
  const partial = mkdtempSync(join(tools, "partial-")), fits = here();
  try {
    await Promise.all(packages.filter((p) => fits(p[3])).map((p) => fetchPackage(p, join(partial, "node_modules", p[0]))));
    // Another project's process may have been faster.
    try { renameSync(partial, home); } catch (e) { if (!existsSync(home)) throw e; }
  } catch (e) {
    throw new Error(`${label} could not be fetched from ${new URL(REGISTRY).host}: ${((e as Error).cause as Error)?.message ?? (e as Error).message}`);
  } finally { rmSync(partial, { recursive: true, force: true }); }
  return home;
};

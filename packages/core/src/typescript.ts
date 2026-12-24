// TypeScript's native checker: the project's, this package's, or one fetched once into a folder the caller names.
import { existsSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { fetched } from "./fetch.ts";
import { TYPESCRIPT } from "./fetched.ts";
import { join } from "./path.ts";

/** The module with the synchronous API in the TypeScript that `from` resolves, if it is new enough to have one. */
const syncOf = (from: string) => {
  for (const dir of createRequire(join(from, "package.json")).resolve.paths("typescript") ?? []) {
    const home = join(dir, "typescript");
    if (!existsSync(join(home, "package.json"))) continue;
    const at = JSON.parse(readFileSync(join(home, "package.json"), "utf8")).exports?.["./sync"];
    return typeof at === "string" ? join(home, at) : undefined;
  }
};

export const findTypeScript = async (project: string, tools?: string, say?: (text: string) => void): Promise<string | undefined> => {
  const found = syncOf(project) ?? syncOf(import.meta.dirname);
  return found || !tools ? found : syncOf(await fetched("TypeScript", TYPESCRIPT, tools, say));
};

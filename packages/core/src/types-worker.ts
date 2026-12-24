// The checker's API blocks while it answers, so it runs beside the server.
import { dirname } from "./path.ts";
import { pathToFileURL } from "node:url";
import { parentPort, workerData } from "node:worker_threads";
import { findTypeScript } from "./typescript.ts";
import { tsconfigsOf } from "./tsconfig.ts";
import { Types, useTypeScript, type Change, type Component } from "./types.ts";

const { dir, tools } = workerData as { dir: string; tools?: string };
const checkers = new Map<string, Types | undefined>();
let unsaved: Change["unsaved"] = {};
let problem: string | undefined;
const ready = findTypeScript(dir, tools, (text) => parentPort!.postMessage({ say: text })).then(async (at) => {
  if (at) useTypeScript(await import(pathToFileURL(at).href));
  else problem = "no TypeScript 7";
}).catch((e) => { problem = String(e?.message ?? e); });

const componentsOf = (file: string): Component[] | undefined => {
  for (const tsconfig of tsconfigsOf(file)) {
    try {
      if (!checkers.has(tsconfig)) { checkers.set(tsconfig, undefined); const types = new Types(dirname(tsconfig), tsconfig); if (Object.keys(unsaved).length) types.changed({ changed: Object.keys(unsaved), unsaved }); checkers.set(tsconfig, types); }
      const found = checkers.get(tsconfig)?.components(file);
      if (found) return found;
    } catch (e) { parentPort!.postMessage({ say: "types: " + String((e as Error).message).split("\n")[0] }); }
  }
};

parentPort!.on("message", async (m: { id?: number; file?: string; change?: Change }) => {
  await ready;
  if (m.change) {
    ({ unsaved } = m.change);
    for (const t of checkers.values()) try { t?.changed(m.change); } catch (e) { parentPort!.postMessage({ say: "types: " + String((e as Error).message).split("\n")[0] }); }
    return;
  }
  parentPort!.postMessage({ id: m.id, components: problem ? undefined : componentsOf(m.file!), problem });
});

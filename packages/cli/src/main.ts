#!/usr/bin/env node
import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { check, setupPrompt } from "@schaukasten/core";

const USAGE = `schaukasten check [folder]   render every component of a React project and say what fails, by cause
schaukasten init [folder]    the same, as a prompt for a coding agent that sets the previews up

  --only <regex>    only the files or components that match
  --sample <n>      at most n components, spread over the project
  --verbose         say what happens, with times`;

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: { only: { type: "string" }, sample: { type: "string" }, verbose: { type: "boolean" }, progress: { type: "boolean" }, help: { type: "boolean", short: "h" } },
});
const [command, dir = "."] = positionals;
const write = process.stdout.write.bind(process.stdout), complain = process.stderr.write.bind(process.stderr);
const leave = (text: string, code: number) => write(text + "\n", () => process.exit(code));
if (values.help || (command !== "check" && command !== "init")) leave(USAGE, values.help ? 0 : 1);
else {
  // What a project's configs and plugins print is not the report.
  process.stdout.write = process.stderr.write = ((_: unknown, a: unknown, b: unknown) => { const done = typeof a === "function" ? a : b; if (typeof done === "function") done(); return true; }) as typeof write;
  process.on("unhandledRejection", () => {});
  const began = performance.now(), sample = Number(values.sample ?? 0);
  const { env } = process, begun = ["config.ts", "setup.ts", "wrapper.tsx", "fixtures"].some((f) => existsSync(join(dir, ".schaukasten", f)));
  const { ok, text, sampled } = await check({
    dir, sample, only: values.only, tools: env.SCHAUKASTEN_TOOLS ?? join(env.XDG_CACHE_HOME ?? join(homedir(), ".cache"), "schaukasten"),
    // For an editor, which shows it.
    ...(values.progress && { progress: (done: number, of: number) => complain(`${done}/${of}\n`) }),
    ...(values.verbose && { say: (...words: unknown[]) => complain((performance.now() - began).toFixed(0).padStart(6) + " " + words.join(" ") + "\n") }),
  });
  leave(ok && command === "init" ? setupPrompt(text, { dir: resolve(dir), command: env.SCHAUKASTEN_COMMAND, sample: sampled ? sample : 0, begun }) : text, ok ? 0 : 1);
}

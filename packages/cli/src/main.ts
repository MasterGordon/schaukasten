#!/usr/bin/env node
import { homedir } from "node:os";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { check, setupPrompt } from "@schaukasten/core";

const USAGE = `schaukasten check [folder]   render every component of a React project and say what fails, by cause
schaukasten init [folder]    the same, as a prompt for a coding agent that sets the previews up

  --only <regex>    only the files or components that match
  --sample <n>      at most n components, spread over the project
  --verbose         say what happens, with times`;

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: { only: { type: "string" }, sample: { type: "string" }, verbose: { type: "boolean" }, help: { type: "boolean", short: "h" } },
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
  const { ok, text } = await check({
    dir, sample, only: values.only, tools: join(process.env.XDG_CACHE_HOME ?? join(homedir(), ".cache"), "schaukasten"),
    ...(values.verbose && { say: (...words: unknown[]) => complain((performance.now() - began).toFixed(0).padStart(6) + " " + words.join(" ") + "\n") }),
  });
  leave(ok && command === "init" ? setupPrompt(text, { sample }) : text, ok ? 0 : 1);
}

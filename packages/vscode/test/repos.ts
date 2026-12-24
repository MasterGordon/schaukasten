// Hovers components of other projects: node test/repos.ts <list.json> <folder for pictures>
// The list: [{ "name", "dir", "file", "line", "word" }], file from dir, line a piece of the source.
import { mkdtempSync, readFileSync, realpathSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { launch } from "./code.ts";

const [, , list, pictures] = process.argv;
type Entry = { name: string; dir: string; file: string; line: string; word: string };
const of = Map.groupBy(JSON.parse(readFileSync(list!, "utf8")) as Entry[], (e) => e.dir);
for (const [dir, entries] of of) {
  const code = await launch(dir, realpathSync(mkdtempSync(join(tmpdir(), "schaukasten-code-"))), join(import.meta.dirname, "../schaukasten.vsix"));
  try {
    for (const { name, file, line, word } of entries) {
      try {
        await code.open(file, readFileSync(join(dir, file), "utf8").split("\n").findIndex((l) => l.includes(line)) + 1);
        const got = await code.hover(line, word, (h) => !!h.image || h.text.includes("No preview"), 90_000);
        console.log(name, word, got.image ? `${got.image.width}x${got.image.height}` : got.text.split("\n")[0], got.ms + " ms");
      } catch (e) { console.log(name, word, "FAILED", (e as Error).message.slice(0, 300)); }
      await code.screenshot(join(pictures!, `${name}-${word}.png`));
    }
    const problems = code.log().split("\n").filter((l) => /problem|Fetching|types:|rror/.test(l)).slice(0, 4);
    if (problems.length) console.log("  " + problems.join("\n  ").slice(0, 600));
  } finally { await code.close(); }
}

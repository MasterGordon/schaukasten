import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { expect, onTestFinished, test } from "vitest";
import { generate } from "../scripts/fetched.ts";
import { fetched } from "../src/fetch.ts";
import { join } from "../src/path.ts";

test("the list of what is fetched is the lockfile's (else: pnpm fetched)", () => {
  expect(readFileSync(join(import.meta.dirname, "../src/fetched.ts"), "utf8")).toBe(generate());
});
test("a package that is not what was locked is not kept", async () => {
  const tools = mkdtempSync(join(tmpdir(), "schaukasten-test-"));
  onTestFinished(() => rmSync(tools, { recursive: true, force: true }));
  globalThis.fetch = async () => new Response("something else");
  await expect(fetched("Vite", [["vite", "1.0.0", "sha512-AAAA"]], tools)).rejects.toThrow("vite does not match its checksum");
  expect(readdirSync(tools)).toEqual([]);
});

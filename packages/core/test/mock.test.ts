import { mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { expect, onTestFinished, test } from "vitest";
import { downloaded } from "../src/fetch.ts";
import { askedFor, Mock } from "../src/mock.ts";
import { join } from "../src/path.ts";
import type { Component, Recipe } from "../src/types.ts";

const component = (props: Record<string, Recipe>): Component => ({ name: "Card", children: false, props: Object.entries(props).map(([name, recipe]) => ({ name, recipe, optional: false, type: "" })) });
const str = (name: string): Recipe => ({ k: "str", name }), num = (name: string): Recipe => ({ k: "num", name });
const folder = () => { const dir = mkdtempSync(join(tmpdir(), "schaukasten-test-")); onTestFinished(() => rmSync(dir, { recursive: true, force: true })); return dir; };

test("the model is asked for texts and amounts, not for what code looks up", () => {
  const asked = askedFor(component({
    article: { k: "obj", props: { id: str("id"), title: str("title"), avatarUrl: str("avatarUrl"), createdAt: str("createdAt"), likes: num("likes"), width: num("width"), tags: { k: "arr", of: str("tags") } } },
    variant: str("variant"), onClick: { k: "fn" },
  }));
  expect(asked?.type).toBe("{ article: { title: string; likes: number; tags: string[] } }");
  expect(asked?.schema).toMatchObject({ required: ["article"], properties: { article: { required: ["title", "likes", "tags"], properties: { tags: { minItems: 3, maxItems: 3 } } } } });
  // The comment above a prop is for the model to read, and its range holds.
  const noted = askedFor(component({ rating: { k: "num", name: "rating", note: "From 1-3", min: 1, max: 3 }, state: str("state"), country: str("country") }));
  expect(noted?.type).toBe("{ rating: number /* From 1-3 */; state: string; country: string }");
  expect(noted?.schema).toMatchObject({ properties: { rating: { type: "integer", minimum: 1, maximum: 3 } } });
  const given = askedFor(component({ state: { k: "one", of: ["Tyrol"] }, country: str("country") }));
  expect([given?.type, given?.schema]).toEqual(['{ state: "Tyrol"; country: string }', expect.objectContaining({ properties: expect.objectContaining({ state: { const: "Tyrol" } }) })]);
  expect(askedFor(component({ state: { k: "one", of: ["Tyrol"] } }))).toBeUndefined();
  expect(askedFor(component({ variant: str("variant"), id: str("id"), open: { k: "bool" } }))).toBeUndefined();
});
test("a download that is not what was expected is not kept, and the previews go on without it", async () => {
  const tools = folder(), fetchBefore = globalThis.fetch;
  onTestFinished(() => { globalThis.fetch = fetchBefore; });
  globalThis.fetch = async () => new Response("something else");
  await expect(downloaded("x", [{ url: "https://example.com/x.gguf", sha256: "00" }], tools)).rejects.toThrow("x.gguf does not match its checksum");
  const said: string[] = [], mock = new Mock(tools, tools, (...words) => said.push(words.join(" ")));
  expect(await mock.of("Card", component({ title: str("title") }))).toBeUndefined();
  expect(await mock.of("Other", component({ title: str("title") }))).toBeUndefined();
  expect(said.filter((s) => s.startsWith("sample data"))).toHaveLength(1);
  expect(readdirSync(tools)).toEqual([]);
});

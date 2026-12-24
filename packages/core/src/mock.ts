// Believable sample data from a small language model on this machine, for those who turn it on: the texts and amounts in a
// component's props. Everything else (ids, links, pictures, dates) stays what the page makes up.
import { spawn, type ChildProcess } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import { globSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { availableParallelism } from "node:os";
import { downloaded } from "./fetch.ts";
import { join } from "./path.ts";
import type { Component, Recipe } from "./types.ts";

const RUNTIME = "b13704";
const ARCHIVES: Record<string, [string, string]> = {
  "linux x64": ["ubuntu-x64.tar.gz", "6cd89475358fdf658b8de0540d453c726c1285844990fa52a6435ba290c05e09"],
  "linux arm64": ["ubuntu-arm64.tar.gz", "97ab7eb95f8c3185003fe4ba091d4511547a8bd7f76350e926c0c7d077e09ed2"],
  "darwin arm64": ["macos-arm64.tar.gz", "f39137df36149e8a12707a914aabe790b7cb93d92502fe05caf2ed9bb8269b6d"],
  "win32 x64": ["win-cpu-x64.zip", "91751962adc1cdb3ec0d0bdf4e9daee210e28072ce4cc67722fb165a2374256b"],
  "win32 arm64": ["win-cpu-arm64.zip", "d9d171ade449bacc47f9881b00c49335104a1d01e9b24e75d39bc89c0df19fe2"],
};
const MODEL = {
  // The 230M one copies a comment instead of doing what it says; this one is as fast here.
  url: "https://huggingface.co/LiquidAI/LFM2.5-350M-GGUF/resolve/657e078c94084481950a2d555a941481f715536b/LFM2.5-350M-Q4_0.gguf",
  sha256: "85e32858daafad55b7bcd6b97a1343ee0661188e8036f9862d14d6b563142f50",
};
/** What was made up for one component, one file each in the folder for tools. */
export const MOCKS = "mock-";

type Schema = { type?: string; [more: string]: unknown };
type Asked = { schema: Schema; /** The same as a TypeScript type, for the model to read. */ type: string; /** Given already, by an example say: there so that the rest fits. */ given?: true };
// What code looks up and no one reads. A "state" or a "type" is asked for: what it means, the other props tell the model.
const CODE = /(^|[a-z])(class|className|variant|icon|mode|locale|keys?|ids?|slug|format|theme|align|html|svg|query|selector|version|token|hash|testId)$/i;
const MADE = /^(src|image|img|avatar|picture|logo|photo)|(Src|Image|Img|Avatar|Url)$|href|link|url|path|[cC]olor|(At|Date|date|time)$|email|(^i|I)d$/;
// Letters, digits and what a sentence needs: left free, a small model wanders off into code.
const TEXT = (most: number) => "^[A-Za-z0-9À-ÖØ-öø-ÿ][A-Za-z0-9À-ÖØ-öø-ÿ '&.,!?:%()+-]{1," + (most - 1) + "}$";
const LONG = /description|excerpt|summary|body|text|content|message|comment|bio|note/i;
const AMOUNT = /price|total|amount|cost|likes|views|count|quantity|stock|followers|replies|comments|age$/i;

/** What to ask the model for; nothing when there is nothing to write. */
export const askedFor = (component: Component): Asked | undefined => {
  let left = 24;
  const of = (name: string, recipe: Recipe, times: number, depth = 0, note = "note" in recipe ? recipe.note : undefined): Asked | undefined => {
    const noted = (type: string) => (note ? type + " /* " + note + " */" : type);
    if (recipe.k === "obj") {
      // Deeper is an app's machinery, not what it shows.
      const parts = depth > 1 ? [] : Object.entries(recipe.props).flatMap(([n, r]) => { const got = of(n, r, times, depth + 1); return got ? [[n, got] as const] : []; });
      if (parts.every(([, a]) => a.given)) return;
      const all = record(parts);
      return { schema: all.schema, type: noted(all.type) };
    }
    if (recipe.k === "arr") {
      const item = recipe.of && of(name, recipe.of, times * 3, depth, undefined);
      return item && { schema: { type: "array", items: item.schema, minItems: 3, maxItems: 3 }, type: noted(item.type + "[]") };
    }
    if (recipe.k === "one" && times === 1 && /^(string|number)$/.test(typeof recipe.of[0]) && !CODE.test(name)) return { schema: { const: recipe.of[0] }, type: noted(JSON.stringify(recipe.of[0])), given: true };
    if (recipe.k !== "str" && recipe.k !== "num") return;
    if (recipe.k === "str" ? CODE.test(name) || MADE.test(name) : false) return;
    if (left < times) return;
    if (recipe.k === "str") {
      left -= times;
      return { schema: { type: "string", pattern: TEXT(LONG.test(name) ? 120 : 40) }, type: noted("string") };
    }
    const rating = /rating|score|stars$/i.test(name), { min, max } = recipe, ranged = min !== undefined || max !== undefined;
    if (!rating && !ranged && !note && !AMOUNT.test(name)) return;
    const minimum = min ?? Math.min(1, max ?? 1), maximum = max ?? Math.max(rating ? 5 : 999, minimum);
    // A grammar can hold whole numbers to a range, not fractions: those stay samples.
    if (!Number.isInteger(minimum) || !Number.isInteger(maximum) || (min === 0 && max === 1)) return;
    left -= times;
    return { schema: { type: "integer", minimum, maximum }, type: noted("number") };
  };
  const parts = component.props.flatMap((p) => { const got = p.optional || p.choices ? undefined : of(p.name, p.recipe, 1); return got ? [[p.name, got] as const] : []; });
  return parts.every(([, a]) => a.given) ? undefined : record(parts);
};
const record = (parts: (readonly [string, Asked])[]): Asked => ({
  schema: { type: "object", properties: Object.fromEntries(parts.map(([n, a]) => [n, a.schema])), required: parts.map(([n]) => n), additionalProperties: false },
  type: "{ " + parts.map(([n, a]) => n + ": " + a.type).join("; ") + " }",
});

const EXAMPLES: [string, string, unknown][] = [
  ["Avatar", "{ name: string }", { name: "Nadia Petrov" }],
  ["EventTeaser", "{ eventName: string /* a concert */; venue: string; city: string; state: string; rating: number /* From 1 to 10 */ }", { eventName: "Autumn Jazz Night", venue: "Riverside Hall", city: "Portland", state: "Oregon", rating: 8 }],
  ["SectionHeader", "{ title: string; subtitle: string }", { title: "Plan your week", subtitle: "Three small steps, every Monday morning" }],
  ["RestaurantRow", "{ restaurantName: string /* Name of a cozy Italian place */; dishes: string[] /* Names of pasta dishes */; country: string }", { restaurantName: "Trattoria da Lucia", dishes: ["Cacio e pepe", "Tagliatelle al ragù", "Pumpkin ravioli"], country: "Italy" }],
  ["TeamList", "{ heading: string; members: { name: string; role: string }[] }", { heading: "Who you will work with", members: [{ name: "Priya Raman", role: "Product designer" }, { name: "Tomás Ortega", role: "Backend engineer" }, { name: "Hannah Weiss", role: "Support lead" }] }],
  ["ProductCard", "{ product: { title: string; description: string /* What makes it special */; tags: string[]; price: number }; reviewers: string[] /* First names */ }", { product: { title: "Walnut desk lamp", description: "Warm light for late evenings, with a dimmer in the foot.", tags: ["Lighting", "Handmade", "New"], price: 84 }, reviewers: ["Mei", "Jonas", "Aisha"] }],
  ["Dropdown", "{ label: string; options: { label: string }[] }", { label: "Sort by", options: [{ label: "Distance" }, { label: "Price" }, { label: "Opening hours" }] }],
];
const question = (name: string, type: string) => "Component: " + name + "\ntype Props = " + type;
const GUARD = `const c = require("child_process").spawn(process.argv[1], process.argv.slice(2), { stdio: ["ignore", "inherit", "inherit"], windowsHide: true });
process.stdin.resume().on("close", () => c.kill()); c.on("error", (e) => { console.error(e.message); process.exit(1); }); c.on("exit", (code) => process.exit(code ?? 1));`;
const PROMPT = "prompt.bin";
type Up = { post: (path: string, body: object) => Promise<any>; before: string; after: string };

const plain = (text: string) => text.toLowerCase().replace(/[^a-z0-9]/g, "");
/** Without the texts that only say the component's name again: the plain sample is as good. */
const without = (data: any, name: string): any =>
  typeof data === "string" ? (plain(data) === name ? undefined : data)
  : Array.isArray(data) ? data.map((d) => without(d, name))
  : data && typeof data === "object" ? Object.fromEntries(Object.entries(data).map(([k, d]) => [k, without(d, name)])) : data;

export class Mock {
  private tools: string;
  private scratch: string;
  private say: (...words: unknown[]) => void;
  private known = new Map<string, unknown>();
  private pending = new Map<string, Promise<void>>();
  private turn: Promise<unknown> = Promise.resolve();
  private child?: ChildProcess;
  private up?: Promise<Up>;
  private idle?: NodeJS.Timeout;
  private broken = false;
  /** Something new was made up. */
  onNew = () => {};
  /** scratch: a folder the caller deletes. */
  constructor(tools: string, scratch: string, say: (...words: unknown[]) => void) {
    this.tools = tools;
    this.scratch = scratch;
    this.say = say;
  }
  /** Fetches what is missing and reads the fixed part of the prompt, before the first component asks. */
  ready() { this.turn = this.turn.then(() => this.running()).then(() => this.rest(), (e) => this.fail(e)); }
  private running() { return (this.up ??= this.start()); }
  private fail(e: Error) {
    // Without it there are still the plain samples: said once, not tried again by this process.
    if (!this.broken) this.say("sample data from the model: " + ((e.cause as Error)?.message ?? e.message));
    this.broken = true;
  }
  /** It takes half a gigabyte: gone after a minute without a question. */
  private rest() {
    clearTimeout(this.idle);
    this.idle = setTimeout(() => { this.up = undefined; this.child?.stdin!.end(); }, 60_000).unref();
  }
  /** Data for a component's props, by prop: at once when known, else after a short wait or not at all; then onNew says when. */
  async of(name: string, component: Component, wait = 500): Promise<unknown> {
    const asked = askedFor(component);
    if (!asked) return;
    const key = createHash("sha256").update([MODEL.sha256, JSON.stringify(EXAMPLES), name, asked.type, JSON.stringify(asked.schema)].join("\n")).digest("hex").slice(0, 24), at = join(this.tools, MOCKS + key + ".json");
    if (!this.known.has(key)) try { this.known.set(key, JSON.parse(readFileSync(at, "utf8"))); } catch {}
    if (this.known.has(key) || this.broken) return this.known.get(key);
    let late = false;
    let work = this.pending.get(key);
    if (!work) {
      work = this.turn.then(() => this.write(name, asked)).then((data) => {
        this.known.set(key, data);
        mkdirSync(this.tools, { recursive: true });
        writeFileSync(at, JSON.stringify(data));
      }).catch((e) => this.fail(e));
      this.pending.set(key, work);
      this.turn = work;
    }
    await Promise.race([work, new Promise<void>((done) => setTimeout(() => { late = true; done(); }, wait))]);
    if (late) work.then(() => { if (this.known.has(key)) this.onNew(); });
    return this.known.get(key);
  }
  private async write(name: string, { schema, type }: Asked) {
    if (this.broken) throw new Error("not available");
    clearTimeout(this.idle);
    const { post, before, after } = await this.running();
    const began = performance.now();
    await post("/slots/0?action=restore", { filename: PROMPT });
    const { content } = await post("/completion", {
      prompt: before + question(name, type) + after, id_slot: 0, cache_prompt: true, json_schema: schema,
      temperature: 0.6, top_k: 40, min_p: 0.1, repeat_penalty: 1.05, n_predict: 900,
    });
    this.rest();
    this.say("sample data for", name, (performance.now() - began).toFixed(0) + " ms");
    return without(JSON.parse(content), plain(name));
  }
  private async start() {
    const [archive, sha256] = ARCHIVES[process.platform + " " + process.arch] ?? [];
    if (!archive) throw new Error("there is no build of llama.cpp for this machine");
    const say = (text: string) => this.say(text);
    const runtime = await downloaded("llama-" + RUNTIME, [{ url: `https://github.com/ggml-org/llama.cpp/releases/download/${RUNTIME}/llama-${RUNTIME}-bin-${archive}`, sha256: sha256! }], this.tools, say);
    const model = await downloaded("model-" + MODEL.sha256.slice(0, 12), [MODEL], this.tools, say);
    // An earlier version's.
    for (const old of globSync("{model,llama}-*", { cwd: this.tools })) if (![runtime, model].includes(join(this.tools, old))) rmSync(join(this.tools, old), { recursive: true, force: true });
    const [program] = globSync("**/llama-server{,.exe}", { cwd: runtime });
    if (!program) throw new Error("llama.cpp came without its server");
    const key = randomBytes(16).toString("hex");
    // Behind a small process that ends it when this one is gone, however that ended: a window that closes may kill this one unasked.
    const child = this.child = spawn(process.execPath, ["-e", GUARD, join(runtime, program), "-m", join(model, MODEL.url.split("/").at(-1)!), "--host", "127.0.0.1", "--port", "0", "-c", "4096", "-np", "1", "-ngl", "0", "-t", String(Math.max(1, Math.min(8, availableParallelism() >> 1))), "--no-webui", "--slot-save-path", this.scratch],
      { stdio: ["pipe", "pipe", "pipe"], detached: process.platform !== "win32", windowsHide: true, env: { ...process.env, LLAMA_API_KEY: key, ELECTRON_RUN_AS_NODE: "1" } });
    child.stdin!.on("error", () => {});
    const port = await new Promise<string>((done, fail) => {
      let said = "";
      const hear = (d: Buffer) => { said = (said + d).slice(-4000); const at = /listening on http:\/\/[^\s:]+:(\d+)/.exec(said); if (at) done(at[1]!); };
      child.stdout!.on("data", hear);
      child.stderr!.on("data", hear);
      child.on("error", fail);
      child.on("exit", (code) => { if (this.child === child) this.up = undefined; fail(new Error("llama.cpp ended (" + code + "): " + said.trim().split("\n").at(-1)?.slice(0, 200))); });
    });
    const post: Up["post"] = async (path, body) => {
      const response = await fetch("http://127.0.0.1:" + port + path, { method: "POST", headers: { "content-type": "application/json", authorization: "Bearer " + key }, body: JSON.stringify(body), signal: AbortSignal.timeout(30_000) });
      if (!response.ok) throw new Error("llama.cpp answers " + response.status);
      return response.json();
    };
    // Everything up to the question is the same each time: read once, then restored from a file, which takes 5 ms.
    const { prompt } = await post("/apply-template", { messages: [
      { role: "system", content: "You write realistic sample data for a component's preview, as JSON. Invent varied, believable values, as they would show in a finished app. Never repeat the name of the component or of a field. A comment says what a value is: follow it, never copy it. Values fit together." },
      ...EXAMPLES.flatMap(([n, t, data]) => [{ role: "user", content: question(n, t) }, { role: "assistant", content: JSON.stringify(data) }]), { role: "user", content: "QUESTION" },
    ] });
    const [before, after] = prompt.split("QUESTION");
    await post("/completion", { prompt: before, n_predict: 0, id_slot: 0, cache_prompt: true });
    await post("/slots/0?action=save", { filename: PROMPT });
    return { post, before, after };
  }
}

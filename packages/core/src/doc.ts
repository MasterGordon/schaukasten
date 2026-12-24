// What the comment above a prop says about its values: a range, examples, and words for the model.
export type Doc = { note?: string; min?: number; max?: number; examples?: string[] };

const N = "(-?\\d+(?:\\.\\d+)?)", EDGE = "(?![\\d.]*\\d|[-/]\\d)";
const RANGES = [
  new RegExp("(?<![\\d./-])" + N + "\\s*(?:-|–|—|\\.{2,3}|…|to|through)\\s*" + N + EDGE, "i"),
  new RegExp("between\\s+" + N + "\\s+and\\s+" + N + EDGE, "i"),
];

export const docOf = (comment: string, tags: { name: string; text?: string }[] = []): Doc => {
  const doc: Doc = {}, said = comment.replace(/\s+/g, " ").replaceAll("*/", "").trim();
  if (said) doc.note = said.slice(0, 160);
  for (const range of RANGES) {
    const [, from, to] = range.exec(said) ?? [];
    if (from !== undefined && Number(from) < Number(to)) { doc.min = Number(from); doc.max = Number(to); break; }
  }
  const [, most] = doc.max === undefined ? /\bout of (\d+)\b/i.exec(said) ?? [] : [];
  if (most) { doc.min = 1; doc.max = Number(most); }
  for (const { name, text = "" } of tags) {
    const value = text.trim(), number = value === "" ? NaN : Number(value);
    if (/^min(imum)?$/.test(name) && !Number.isNaN(number)) doc.min = number;
    if (/^max(imum)?$/.test(name) && !Number.isNaN(number)) doc.max = number;
    // Code that shows how to use it is not a value.
    if (name === "example" && value && !/\n|```|^</.test(value)) (doc.examples ??= []).push(value);
  }
  return doc;
};
const parsed = (text: string) => { try { return JSON.parse(text) as unknown; } catch {} };
/** The examples that are values of a type, as those. */
export const examplesOf = (doc: Doc, type: "string" | "number" | "array" | "object") => {
  const all = (doc.examples ?? []).map((e) => type === "string" ? e.replace(/^(["'`])(.*)\1$/, "$2") : type === "number" ? Number(e) : parsed(e))
    .filter((e) => type === "number" ? !Number.isNaN(e) : type === "array" ? Array.isArray(e) : type === "object" ? !!e && typeof e === "object" && !Array.isArray(e) : true);
  return all.length ? all : undefined;
};

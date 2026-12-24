// What the mock editor knows about a source: enough for the examples and for what a visitor makes of them.

/** Where the bracket that opens at `from` closes; strings are skipped. */
export const closing = (text: string, from: number): number => {
  const pairs: Record<string, string> = { "{": "}", "(": ")", "[": "]" }, open: string[] = [];
  for (let i = from; i < text.length; i++) {
    const c = text[i]!;
    if (c === '"' || c === "'" || c === "`") { const end = text.indexOf(c, i + 1); if (end < 0) return -1; i = end; continue; }
    if (pairs[c]) open.push(pairs[c]);
    else if (c === open.at(-1)) { open.pop(); if (!open.length) return i; }
  }
  return -1;
};

export type Prop = { name: string; optional: boolean; kind: "choice" | "boolean" | "number" | "text" | "call"; choices?: string[] };

export const propsOf = (source: string, name: string): Prop[] => {
  const at = new RegExp(`(?:const|function)\\s+${name}\\b`).exec(source);
  if (!at) return [];
  const list = source.indexOf("(", at.index), end = closing(source, list);
  const type = /\}\s*:\s*([A-Z]\w*|\{)/.exec(source.slice(list, end + 1));
  if (!type) return [];
  let body = list + type.index + type[0].length - 1;
  if (type[1] !== "{") {
    const named = new RegExp(`(?:type|interface)\\s+${type[1]}\\b[^{]*`).exec(source);
    if (!named) return [];
    body = named.index + named[0].length;
  }
  const members = source.slice(body + 1, closing(source, body)).split(/[;\n,]/);
  return members.flatMap((m): Prop[] => {
    const [, key, optional, of] = /^\s*(\w+)(\?)?\s*:\s*(.+?)\s*$/.exec(m) ?? [];
    if (!key || !of) return [];
    const choices = [...of.matchAll(/"([^"]*)"/g)].map((c) => c[1]!);
    const kind = choices.length ? "choice" : of === "boolean" ? "boolean" : of === "number" ? "number" : of.includes("=>") ? "call" : "text";
    return [{ name: key, optional: !!optional, kind, ...(choices.length && { choices }) }];
  });
};

const title = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
/** Props for each picture: one per value of the first prop that has a fixed list, or a single one. */
export const samples = (props: Prop[], name: string, picked: Record<string, unknown> = {}): Record<string, unknown>[] => {
  const first = props.find((p) => p.kind === "choice" && picked[p.name] === undefined);
  return (first?.choices ?? [undefined]).map((value) => {
    const of: Record<string, unknown> = {};
    for (const p of props) {
      if (picked[p.name] !== undefined) of[p.name] = picked[p.name];
      else if (p === first) of[p.name] = value;
      else if (p.kind === "text" && (!p.optional || p.name === "children")) of[p.name] = value ? title(value) : name;
      else if (p.optional) continue;
      else of[p.name] = { choice: p.choices?.[0], boolean: false, number: 3, call: () => {}, text: name }[p.kind];
    }
    return of;
  });
};

/** The JSX element whose name starts at `at`, if one does. */
export const elementAt = (source: string, at: number): string | undefined => {
  if (source[at - 1] !== "<") return;
  let depth = 0;
  for (let i = at - 1; i < source.length; i++) {
    if (source[i] === "{") { i = closing(source, i); if (i < 0) return; continue; }
    if (source[i] !== "<") continue;
    const close = source[i + 1] === "/";
    let end = i;
    while (end < source.length && source[end] !== ">") {
      if (source[end] === "{") end = closing(source, end);
      else if (source[end] === '"') end = source.indexOf('"', end + 1);
      if (end < 0) return;
      end++;
    }
    if (close) depth--; else if (source[end - 1] !== "/") depth++;
    i = end;
    if (depth === 0) return source.slice(at - 1, end + 1);
  }
};

export type Found = { file: string; name: string; from: number; to: number; usage?: string };
export const define = (source: string, name: string) => new RegExp(`(?:const|function)\\s+(${name})\\b`).exec(source);
/** The component whose name is at an offset, and how it is used there. */
export const find = (files: Record<string, string>, file: string, offset: number): Found | undefined => {
  if (!/\.tsx$/.test(file)) return;
  const source = files[file]!;
  let from = offset, to = offset;
  while (/\w/.test(source[from - 1] ?? "")) from--;
  while (/\w/.test(source[to] ?? "")) to++;
  const name = source.slice(from, to);
  if (!/^[A-Z]/.test(name)) return;
  const home = Object.keys(files).find((f) => f.endsWith(".tsx") && define(files[f]!, name) && new RegExp(`export (?:const|function) ${name}\\b`).test(files[f]!) && !/createContext/.test(files[f]!.slice(define(files[f]!, name)!.index).split("\n")[0]!));
  return home ? { file: home, name, from, to, usage: elementAt(source, from) } : undefined;
};
/** The component the cursor is in or after, for the side panel. */
export const near = (files: Record<string, string>, file: string, offset: number): { file: string; name: string } | undefined => {
  let last: string | undefined;
  for (const m of (files[file] ?? "").matchAll(/export (?:const|function) ([A-Z]\w*)/g)) if (!last || m.index <= offset) last = m[1];
  return last && file.endsWith(".tsx") ? { file, name: last } : undefined;
};

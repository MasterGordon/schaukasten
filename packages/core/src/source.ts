// What the text at a position names: a component of this file, or one it imports, with the literal props of a usage.
import { dirname } from "./path.ts";
import { aliased, read, resolveFrom } from "./tsconfig.ts";

export type Found = { file: string; name: string; usage?: Usage };
/** code: what the other props say, to be run in the file they are in. */
export type Usage = { props: Record<string, unknown>; children?: string; code?: Record<string, string>; from?: string };

const wordAt = (line: string, column: number) => {
  for (const m of line.matchAll(/[A-Za-z_$][\w$]*/g))
    if (m.index <= column && column < m.index + m[0].length) return { word: m[0], from: m.index };
};

const resolve = (from: string, specifier: string) => {
  const at = specifier.startsWith(".") ? resolveFrom(dirname(from), specifier.replace(/\.js$/, "")) : aliased(from, specifier);
  return at && /\.[jt]sx?$/.test(at) ? at : undefined;
};
/** The file that has a component, through the index files that pass it on. */
const follow = (file: string, name: string, depth = 4): { file: string; name: string } | undefined => {
  const text = read(file);
  if (/\.[jt]sx$/.test(file) && [...exportsOf(text).values()].includes(name)) return { file, name };
  if (!depth) return;
  for (const m of text.matchAll(/^export\s*(?:\*|\{([^}]*)\})\s*from\s*["']([^"']+)["']/gm)) {
    let inner: string | undefined = m[1] === undefined && name !== "default" ? name : undefined;
    for (const part of m[1]?.split(",") ?? []) {
      const [from, as] = part.trim().split(/\s+as\s+/);
      if ((as ?? from) === name) inner = from;
    }
    const next = inner && resolve(file, m[2]!);
    const found = next && follow(next, inner!, depth - 1);
    if (found) return found;
  }
};

/** The components a file exports, by the name it declares and the name it exports them as. */
export const exportsOf = (text: string) => {
  const found = new Map<string, string>();
  for (const m of text.matchAll(/^export\s+(?:const|let|function|class)\s+([A-Z][\w$]*)/gm)) found.set(m[1]!, m[1]!);
  for (const m of text.matchAll(/^export\s+default\s+(?:function\s+|class\s+|(?:React\.)?(?:memo|forwardRef)\()?([A-Z][\w$]*)/gm)) found.set(m[1]!, "default");
  for (const m of text.matchAll(/^export\s*\{([^}]*)\}\s*;?\s*$/gm))
    for (const part of m[1]!.split(",")) {
      const [local, as] = part.trim().split(/\s+as\s+/);
      if (local && /^[A-Z]/.test(local)) found.set(local, as ?? local);
    }
  return found;
};

// What an expression needs that is not the language's.
const KNOWN = new Set("true false null undefined typeof new in instanceof void Math Date JSON Object Array String Number Boolean Map Set parseInt parseFloat Infinity NaN Intl RegExp".split(" "));
const needs = (code: string) => new Set([...code
  .replace(/"(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*'/g, '""')
  .replace(/`[^`]*`/g, (t) => [...t.matchAll(/\$\{([^}]*)\}/g)].map((m) => "(" + m[1] + ")").join() || '""')
  .replace(/\s(?:as|satisfies)\s+[\w.$]+(?:<[^>]*>)?(?:\[\])*/g, "")
  .replace(/[\w-]+=(?=["'{])/g, "")
  .replace(/([{,]\s*)[\w$]+\s*:/g, "$1")
  .matchAll(/(?<![\w$]|(?<!\.\.)\.)[A-Za-z_$][\w$]*/g)].map((m) => m[0]).filter((n) => !KNOWN.has(n)));
const escaped = (name: string) => name.replaceAll("$", "\\$");
/** Where an expression ends: at a semicolon, or a line that does not go on. */
const ending = (text: string, from: number) => {
  let depth = 0;
  for (let i = from; i < text.length; i++) {
    const c = text[i]!;
    if (/[([{]/.test(c)) depth++;
    else if (/[)\]}]/.test(c)) { if (!depth--) return i; }
    else if (!depth && (c === ";" || (c === "\n" && !/^\s*[.?:&|+]/.test(text.slice(i + 1, i + 80)) && !/[=(,?:&|+]\s*$/.test(text.slice(from, i))))) return i;
  }
  return text.length;
};
/** An expression that stands for itself at the top of the file, with the locals it needs before it; none when one of them
 *  is only known while the app runs, like the props of the component around it. */
const standalone = (text: string, before: number, code: string): string | undefined => {
  const lines: string[] = [], seen = new Set<string>();
  const add = (name: string, before: number): boolean => {
    if (seen.has(name)) return true;
    if (seen.add(name).size > 12) return false;
    const n = escaped(name), above = text.slice(0, before);
    const declared = [...above.matchAll(new RegExp("^[ \\t]+(?:const|let)\\s+(?:" + n + "\\b[^=\\n]*|[{[][^=;]*?(?<![\\w$.])" + n + "(?![\\w$]|\\s*:)[^=;]*?[}\\]][^=\\n]*)=(?![=>])", "gm"))].at(-1);
    // The one of a list's: its first.
    const each = [...above.matchAll(new RegExp("([\\w$][\\w$.?]*?)\\??\\.map\\(\\s*(?:\\(\\s*)?(?:(" + n + ")\\b|(\\{[^}]*(?<![\\w$])" + n + "(?![\\w$]|\\s*:)[^}]*\\})|[\\w$]+\\s*,\\s*(" + n + ")\\b)", "g"))].at(-1);
    if (each && each.index > (declared?.index ?? -1)) {
      if (each[4]) { lines.push("const " + name + " = 0;"); return true; }
      if (!all(each[1]!, each.index)) return false;
      lines.push("const " + (each[2] ?? each[3]) + " = (" + each[1] + ")[0];");
      return true;
    }
    if (declared) {
      const from = declared.index + declared[0].length, value = text.slice(from, ending(text, from));
      if (!all(value.replace(/\buse(?:State|Memo|Callback|Ref)\b(?:<[^(]*>)?/g, ""), declared.index)) return false;
      lines.push(declared[0].trim() + value + ";");
      return true;
    }
    return new RegExp("^(?:export\\s+)?(?:const|let|var|function|class|enum)\\s+(?:" + n + "\\b|[{[][^=]*\\b" + n + "\\b)", "m").test(text)
      || [...text.matchAll(/^import\s+(?!type\b)([^;"']*?)\s+from\s/gm)].some((m) => new RegExp("(?<![\\w$])" + n + "(?![\\w$]|\\s+as\\b)").test(m[1]!));
  };
  const all = (code: string, before: number) => [...needs(code)].every((name) => add(name, before));
  if (!all(code, before)) return;
  return lines.length ? "{ " + lines.join("\n") + "\nreturn (" + code + "); }" : "(" + code + ")";
};

/** A tag's literal attributes and plain text child, and the code of the other attributes. */
const usage = (from: string, text: string, at: number): Usage => {
  const props: Record<string, unknown> = {}, code: Record<string, string> = {};
  const found = attributes(text, at, props, code);
  return Object.keys(code).length ? { ...found, code, from } : found;
};
const attributes = (text: string, at: number, props: Usage["props"], code: Record<string, string>): Usage => {
  let i = at;
  while (i < text.length) {
    while (/\s/.test(text[i] ?? "")) i++;
    if (text[i] === ">" || text.startsWith("/>", i)) break;
    const name = /^[\w-]+/.exec(text.slice(i, i + 80))?.[0];
    if (!name) { // a spread or a comment
      if (text[i] !== "{") return { props };
      i = closing(text, i);
      continue;
    }
    i += name.length;
    if (text[i] !== "=") { props[name] = true; continue; }
    i++;
    if (text[i] === '"' || text[i] === "'") {
      const end = text.indexOf(text[i]!, i + 1);
      props[name] = text.slice(i + 1, end);
      i = end + 1;
    } else if (text[i] === "{") {
      const end = closing(text, i);
      const value = text.slice(i + 1, end - 1).trim();
      if (/^(-?\d+(\.\d+)?|true|false|"[^"\\]*")$/.test(value)) props[name] = JSON.parse(value);
      else if (name !== "key" && name !== "ref") {
        const alone = standalone(text, at, value);
        if (alone) code[name] = alone;
      }
      i = end;
    } else return { props };
  }
  if (text[i] !== ">") return { props };
  const child = /^>\s*([^<{}\s][^<{}]*?)\s*</.exec(text.slice(i, i + 200))?.[1];
  return child ? { props, children: child } : { props };
};

const closing = (text: string, from: number) => {
  let depth = 0;
  for (let i = from; i < text.length; i++) {
    if (text[i] === "{") depth++;
    else if (text[i] === "}" && --depth === 0) return i + 1;
  }
  return text.length;
};

export const find = (file: string, text: string, line: number, column: number): Found | undefined => {
  const lines = text.split("\n");
  const at = wordAt(lines[line] ?? "", column);
  if (!at || !/^[A-Z]/.test(at.word)) return;
  const tag = /<\/?$/.test(lines[line]!.slice(0, at.from));
  let offset = at.from + at.word.length;
  for (let i = 0; i < line; i++) offset += lines[i]!.length + 1;
  const used = tag && lines[line]![at.from - 1] === "<" ? { usage: usage(file, text, offset) } : {};
  const own = exportsOf(text).get(at.word);
  if (own) return { file, name: own, ...used };
  for (const m of text.matchAll(/^import\s+(?!type\b)([^;]*?)\s+from\s+["']([^"']+)["']/gm)) {
    const clause = m[1]!;
    const target = resolve(file, m[2]!);
    if (!target) continue;
    if (new RegExp("^" + at.word + "\\b").test(clause)) return { ...(follow(target, "default") ?? { file: target, name: "default" }), ...used };
    const named = /\{([^}]*)\}/.exec(clause)?.[1]?.split(",") ?? [];
    for (const part of named) {
      const [exported, local] = part.trim().split(/\s+as\s+/);
      if ((local ?? exported) === at.word) {
        const found = follow(target, exported!);
        return found && { ...found, ...used };
      }
    }
  }
};

/** What the position names, else the component it is in: the last one declared before it, or the file's first. */
export const near = (file: string, text: string, line: number, column: number): Found | undefined => {
  if (!/\.[jt]sx$/.test(file)) return;
  const named = find(file, text, line, column);
  if (named) return named;
  let first: string | undefined, last: string | undefined;
  const exported = exportsOf(text);
  for (const [i, l] of text.split("\n").entries()) {
    const name = exported.get(/^(?:export\s+)?(?:default\s+)?(?:async\s+)?(?:const|let|var|function|class)\s+([A-Z][\w$]*)/.exec(l)?.[1] ?? "");
    if (!name) continue;
    first ??= name;
    if (i <= line) last = name;
  }
  const name = last ?? first ?? [...exported.values()][0];
  return name ? { file, name } : undefined;
};

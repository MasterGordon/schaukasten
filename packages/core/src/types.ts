// What a component takes, read from the TypeScript 7 (native) checker: a small recipe for a value of each prop.
import { readFileSync } from "node:fs";
import { docOf, examplesOf, type Doc } from "./doc.ts";
import type * as Sync from "typescript/sync";

export type Recipe =
  | { k: "lit"; v: unknown }
  | { k: "str"; name: string; note?: string }
  | { k: "num"; name: string; note?: string; min?: number; max?: number }
  | { k: "bool" }
  | { k: "fn" }
  | { k: "node" }
  | { k: "date" }
  | { k: "obj"; props: Record<string, Recipe>; note?: string }
  | { k: "arr"; of?: Recipe; note?: string }
  | { k: "one"; of: unknown[] }
  | { k: "none" };

export type Prop = { name: string; optional: boolean; recipe: Recipe; choices?: (string | number)[]; type: string; min?: number; max?: number };
export type Change = { changed?: string[]; created?: string[]; deleted?: string[]; unsaved: Record<string, string> };
export type Component = { name: string; props: Prop[]; children: boolean };

let SymbolFlags: typeof Sync.SymbolFlags, TypeFlags: typeof Sync.TypeFlags, API: typeof Sync.API;
/** The project's own TypeScript 7, or one that was fetched: neither is shipped. */
export const useTypeScript = (sync: typeof Sync) => { ({ SymbolFlags, TypeFlags, API } = sync); };

/** A path as the checker knows it: on Windows with a small drive letter, or it does not see that a file came. */
const known = (p: string) => p.replace(/^[A-Z]:/, (d) => d.toLowerCase());

export class Types {
  api: any;
  snapshot: any;
  config: string;
  root: string;
  /** Types a component's props may still be looked into: an editor's whole state has thousands. */
  left = 0;
  /** The objects around the one looked at: a tree's nodes end where they repeat. */
  private around: string[] = [];
  private given = new Set<string>();
  constructor(root: string, config: string) {
    this.root = known(root);
    this.config = known(config);
    this.api = new (API as any)({ cwd: this.root });
    this.snapshot = this.api.createSnapshot({ openProjects: [this.config] });
  }
  get project() {
    return this.snapshot.getConfiguredProject(this.config) ?? this.snapshot.getProjects()[0];
  }
  /** Files that changed, came or went, and the text of those not saved. */
  changed(what: Change) {
    const { unsaved, ...lists } = what, fileNotifications = Object.fromEntries(Object.entries(lists).map(([how, of]) => [how, of?.map(known)]));
    // It keeps the text it was once given, also when it is no longer given: from then on what the file says.
    for (const f of Object.keys(unsaved)) this.given.add(f);
    const files = Object.fromEntries([...this.given].flatMap((f) => { try { return [[known(f), unsaved[f] ?? readFileSync(f, "utf8")]]; } catch { return []; } }));
    const next = this.snapshot.update({ /* Opened again: else it does not see that files came. */ openProjects: [this.config], fileNotifications, fileSystem: { kind: "layer", files } });
    this.snapshot.dispose();
    this.snapshot = next;
  }
  /** The components a file exports, by export name. */
  components(file: string): Component[] | undefined {
    const { checker } = this.project;
    const module = checker.getSymbolOfSourceFile(known(file));
    if (!module) return;
    const found: Component[] = [];
    for (const symbol of checker.getExportsOfModule(module)) {
      const component = this.component(checker, symbol.name, symbol);
      if (component) found.push(component);
    }
    return found;
  }
  private component(checker: any, name: string, symbol: any): Component | undefined {
    if (symbol.flags & SymbolFlags.Alias) symbol = checker.getAliasedSymbol(symbol);
    if (!(symbol.flags & SymbolFlags.Value)) return;
    if (name !== "default" && !/^[A-Z]/.test(name)) return;
    const type = checker.getTypeOfSymbol(symbol);
    const call = type.getCallSignatures()[0];
    const signature = call ?? type.getConstructSignatures()[0];
    if (!signature) return;
    // A component returns an element, or is a class whose instances render.
    const returned = signature.getReturnType?.() ?? checker.getReturnTypeOfSignature?.(signature);
    if (returned) {
      const text: string = checker.typeToString(returned);
      if (call ? !/Element|ReactNode|ReactPortal|\bany\b|^null$/.test(text) || /^Promise<[^|]*>$/.test(text) : !returned.getProperties().some((p: any) => p.name === "render")) return;
    }
    const parameter = signature.getParameters()[0];
    if (!parameter) return { name, props: [], children: false };
    const props = checker.getTypeOfSymbol(parameter);
    this.left = 300;
    this.around = [];
    const out: Prop[] = [];
    let children = false;
    for (const property of props.getProperties()) {
      if (property.name === "children") { children = true; continue; }
      const from = property.declarations?.[0]?.path ?? "";
      if (String(from).includes("node_modules") && property.flags & SymbolFlags.Optional) continue;
      if (/^(className|style|ref|key|as|asChild)$/.test(property.name)) continue;
      const optional = !!(property.flags & SymbolFlags.Optional);
      const of = checker.getNonNullableType(checker.getTypeOfSymbol(property));
      const choices = this.choices(of), doc = this.doc(checker, property);
      out.push({ name: property.name, optional, type: checker.typeToString(of), min: doc.min, max: doc.max, ...(choices && { choices }), recipe: optional ? { k: "none" } : this.recipe(checker, property.name, of, 0, doc) });
    }
    return { name, props: out, children };
  }
  private doc(checker: any, property: any): Doc {
    try {
      const said = property.getDocumentationComment(checker), text = (of: any): string => typeof of === "string" ? of : (of ?? []).map((p: any) => p.text ?? p).join("");
      return docOf(text(said), property.getJsDocTags(checker).map((t: any) => ({ name: t.name, text: text(t.text) })));
    } catch { return {}; }
  }
  private choices(type: any) {
    if (!(type.flags & TypeFlags.Union)) return;
    const types = type.getTypes();
    if (types.every((t: any) => t.flags & (TypeFlags.StringLiteral | TypeFlags.NumberLiteral))) return types.map((t: any) => t.value);
  }
  private recipe(checker: any, name: string, type: any, depth: number, doc: Doc = {}): Recipe {
    const { note, min, max } = doc;
    if (this.left-- <= 0) return { k: "none" };
    const text: string = checker.typeToString(type);
    if (/^(React\.)?(ReactNode|ReactElement|JSX\.Element)/.test(text)) return { k: "node" };
    if (text === "Date") return { k: "date" };
    const f = type.flags;
    if (f & (TypeFlags.StringLiteral | TypeFlags.NumberLiteral)) return { k: "lit", v: type.value };
    const given = (as: Parameters<typeof examplesOf>[1]): Recipe | undefined => { const of = examplesOf(doc, as); return of && { k: "one", of }; };
    if (f & TypeFlags.String) return given("string") ?? { k: "str", name, note };
    if (f & TypeFlags.Number) return given("number") ?? { k: "num", name, note, min, max };
    if (text === "boolean" || f & TypeFlags.BooleanLiteral) return { k: "bool" };
    if (f & TypeFlags.Union) {
      const literals = this.choices(type);
      if (literals) return { k: "one", of: literals };
      const first = type.getTypes().find((t: any) => !(t.flags & (TypeFlags.Undefined | TypeFlags.Null)));
      return first ? this.recipe(checker, name, first, depth, doc) : { k: "none" };
    }
    if (type.getCallSignatures?.().length) return { k: "fn" };
    if (checker.isArrayLikeType(type)) {
      const whole = given("array");
      if (whole) return whole;
      const of = type.getNumberIndexType();
      return !of || depth > 4 || this.around.includes(checker.typeToString(of)) ? { k: "arr" } : { k: "arr", note, of: this.recipe(checker, name, of, depth + 1, { ...doc, note: undefined }) };
    }
    if (f & (TypeFlags.Object | TypeFlags.Intersection)) {
      const whole = given("object"), props: Record<string, Recipe> = {};
      if (whole) return whole;
      if (depth > 4) return { k: "obj", props };
      this.around.push(text);
      const all = type.getProperties(), optional = (p: any) => !!(p.flags & SymbolFlags.Optional);
      for (const property of [...all.filter((p: any) => !optional(p)), ...all.filter(optional)]) {
        const of = checker.getNonNullableType(checker.getTypeOfSymbol(property));
        // What may be missing is there too, as far as it is the project's own, says nothing went wrong and leaves enough for the rest.
        if (optional(property) && (depth > 2 || this.left < 150 || /error|fail|invalid|deleted|expired|disabled/i.test(property.name)
          || String(property.declarations?.[0]?.path ?? "").includes("node_modules") || this.around.includes(checker.typeToString(of)))) continue;
        props[property.name] = this.recipe(checker, property.name, of, depth + 1, this.doc(checker, property));
      }
      this.around.pop();
      return { k: "obj", props, note };
    }
    return { k: "none" };
  }
  close() { this.api.close(); }
}

// Compiles the mock project and draws a component of it, in the page: the extension has Vite and Chrome for that.
import { Component, createContext, Fragment, h, render, type ComponentChildren, type VNode } from "preact";
import * as hooks from "preact/hooks";
import { propsOf, samples, type Found } from "./read.ts";

export type Files = Record<string, string>;
const REACT = { ...hooks, createContext, Fragment, createElement: h };
let transform: typeof import("sucrase").transform | undefined;
export const ready = async () => { transform ??= (await import("sucrase")).transform; };

export const project = (files: Files) => {
  const done = new Map<string, Record<string, any>>(), css = new Set<string>();
  const load = (file: string): Record<string, any> => {
    const before = done.get(file);
    if (before) return before;
    const source = files[file];
    if (source === undefined) throw new Error("there is no " + file);
    const exports: Record<string, any> = {};
    done.set(file, exports);
    if (file.endsWith(".css")) { css.add(file); return exports; }
    const { code } = transform!(source, { transforms: ["typescript", "jsx", "imports"], production: true, filePath: file });
    const here = file.split("/").slice(0, -1);
    const require = (id: string) => {
      if (id === "react") return REACT;
      const path = [...here];
      for (const part of id.split("/")) if (part === "..") path.pop(); else if (part !== ".") path.push(part);
      const at = path.join("/");
      return load(files[at] === undefined ? at + ".tsx" : at);
    };
    new Function("require", "exports", "React", code)(require, exports, REACT);
    return exports;
  };
  return { load, css: () => [...css].map((f) => files[f]).join("\n") };
};

export type Ask = Pick<Found, "file" | "name" | "usage"> & { from?: string; picked?: Record<string, unknown> };
export const WRAPPER = ".schaukasten/wrapper.tsx";
/** The elements of a preview: a usage as it is written, or one for each variant. */
export const elements = (files: Files, ask: Ask): { all: VNode[]; css: string } => {
  const build = (f: Files) => { const p = project(f), wrap = f[WRAPPER] === undefined ? undefined : p.load(WRAPPER).default; return { p, wrap: (el: VNode) => (wrap ? h(wrap, null, el) : el) }; };
  if (ask.usage && ask.from) {
    try {
      const { p, wrap } = build({ ...files, [ask.from]: files[ask.from] + "\nexport const usage__ = (" + ask.usage + ");" });
      return { all: [wrap(p.load(ask.from).usage__)], css: p.css() };
    } catch { /* It needs what only the code around it has: shown like its definition. */ }
  }
  const { p, wrap } = build(files), of = p.load(ask.file)[ask.name];
  if (typeof of !== "function") throw new Error(ask.name + " is not a component");
  return { all: samples(propsOf(files[ask.file]!, ask.name), ask.name, ask.picked).map((props) => wrap(h(of, props))), css: p.css() };
};

class Guard extends Component<{ failed: (e: Error) => void; children?: ComponentChildren }, { broken?: boolean }> {
  override componentDidCatch(e: Error) { this.setState({ broken: true }); this.props.failed(e); }
  render() { return this.state.broken ? null : this.props.children; }
}
const BASE = `:host{all:initial;display:block}
.stage{display:flex;flex-wrap:wrap;align-items:center;align-content:flex-start;gap:12px;padding:20px;box-sizing:border-box;min-height:100%;background:#fff;color:#18181b;font:15px/1.4 system-ui,sans-serif}
.stage.dark{background:#18181b;color:#fafafa}`;
let count = 0;
export const draw = (root: ShadowRoot, files: Files, ask: Ask, theme: string, failed: (message?: string) => void) => {
  const said = (e: unknown) => failed(String((e as Error)?.message ?? e).split("\n")[0]!.replace(/^Error transforming [^:]*: /, ""));
  try {
    const { all, css } = elements(files, ask);
    failed();
    render(h(Fragment, null, h("style", null, BASE + css), h(Guard, { key: ++count, failed: said }, h("div", { class: "stage " + theme }, all))), root as unknown as Element);
  } catch (e) { said(e); }
};

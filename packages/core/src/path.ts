// Paths as Vite writes them, on Windows too: forward slashes and a capital drive letter, so that they compare as text.
import * as node from "node:path";

export const slash = (p: string) => (node.sep === "\\" ? p.replaceAll("\\", "/").replace(/^[a-z]:/, (d) => d.toUpperCase()) : p);
export const join = (...parts: string[]) => slash(node.join(...parts));
export const resolve = (...parts: string[]) => slash(node.resolve(...parts));
export const relative = (from: string, to: string) => slash(node.relative(from, to));
export const dirname = (p: string) => slash(node.dirname(p));
export const { isAbsolute } = node;
/** Where Vite serves a file from. */
export const served = (file: string) => "/@fs" + (file.startsWith("/") ? "" : "/") + file;

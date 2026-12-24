// Colors for TSX and CSS like VS Code's dark theme; a line at a time is not needed, a source is a screenful.
const TSX = /(?<comment>\/\/.*|\/\*[^]*?\*\/)|(?<string>"[^"\n]*"?|'[^'\n]*'?|`[^`]*`?)|(?<flow>\b(?:import|export|from|return|if|else|throw|default)\b)|(?<word>\b(?:const|function|type|interface|new|typeof|true|false|null|undefined)\b)|(?<tag>(?<=<\/?)[a-z]\w*)|(?<type>\b[A-Z]\w*|\b(?:string|number|boolean)\b)|(?<call>\b\w+(?=\())|(?<number>\b\d[\w.]*)|(?<name>\b[a-z_]\w*)/g;
const CSS = /(?<comment>\/\*[^]*?\*\/)|(?<string>"[^"\n]*"?)|(?<css>[.#:][\w-]+(?=[^{};]*\{))|(?<name>[\w-]+(?=\s*:))|(?<number>#[\da-fA-F]{3,8}\b|-?\b\d[\w.%]*)|(?<string2>\b[a-z][\w-]*)/g;
export const tokens = (source: string, file: string): [kind: string, text: string][] => {
  const got: [string, string][] = [];
  let last = 0;
  for (const m of source.matchAll(file.endsWith(".css") ? CSS : TSX)) {
    if (m.index > last) got.push(["", source.slice(last, m.index)]);
    got.push([Object.entries(m.groups!).find(([, v]) => v !== undefined)![0], m[0]]);
    last = m.index + m[0].length;
  }
  got.push(["", source.slice(last)]);
  return got;
};

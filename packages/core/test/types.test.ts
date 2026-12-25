import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join as at } from "node:path";
import * as sync from "typescript/sync";
import { expect, test } from "vitest";
import { join, slash } from "../src/path.ts";
import { Types, useTypeScript } from "../src/types.ts";

test("a file that comes, changes without being saved and goes, by paths as Vite writes them", () => {
  useTypeScript(sync);
  const dir = slash(realpathSync.native(mkdtempSync(at(tmpdir(), "schaukasten-types-")))), file = join(dir, "src/New.tsx");
  const write = (f: string, text: string) => writeFileSync(join(dir, f), text);
  mkdirSync(join(dir, "src"));
  write("tsconfig.json", '{ "compilerOptions": { "jsx": "preserve" }, "include": ["src"] }');
  write("src/Old.tsx", "export const Old = (p: { a: string }): any => p.a;\n");
  const types = new Types(dir, join(dir, "tsconfig.json")), props = () => types.components(file)?.[0]?.props.map((p) => p.name);
  try {
    expect(types.components(join(dir, "src/Old.tsx"))?.[0]?.name).toBe("Old");
    // Lines that end as on Windows, too.
    write("src/New.tsx", "type Props = {\r\n  /** From 1-3 */\r\n  stars: number;\r\n};\r\nexport const New = (p: Props): any => p.stars;\r\n");
    types.changed({ created: [file], unsaved: {} });
    expect(types.components(file)?.[0]?.props[0]).toMatchObject({ name: "stars", min: 1, max: 3 });
    types.changed({ changed: [file], unsaved: { [file]: "export const New = (p: { b: string; c: string }): any => p.b;\n" } });
    expect(props()).toEqual(["b", "c"]);
    types.changed({ changed: [file], unsaved: {} });
    expect(props()).toEqual(["stars"]);
  } finally {
    types.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

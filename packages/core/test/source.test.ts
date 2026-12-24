import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "../src/path.ts";
import { expect, onTestFinished, test } from "vitest";
import { exportsOf, find } from "../src/source.ts";

const project = (files: Record<string, string>) => {
  const dir = mkdtempSync(join(tmpdir(), "schaukasten-test-"));
  onTestFinished(() => rmSync(dir, { recursive: true, force: true }));
  for (const [f, text] of Object.entries(files)) { mkdirSync(dirname(join(dir, f)), { recursive: true }); writeFileSync(join(dir, f), text); }
  return (f: string) => join(dir, f);
};

test("the components a file exports, by local name and export name", () => {
  expect([...exportsOf("export const A = 1;\nconst B = 2, C = 3;\nexport { B, C as D };\nexport default memo(E);\nexport const lower = 1;")])
    .toEqual([["A", "A"], ["E", "default"], ["B", "B"], ["C", "D"]]);
});

test("a usage has its literal props and its text", () => {
  const at = project({ "Button.tsx": "export const Button = () => null;" });
  const text = 'import { Button } from "./Button";\nconst x = <Button variant="ghost" size={2} on={f}>Go</Button>;';
  expect(find(at("App.tsx"), text, 1, 12)).toEqual({ file: at("Button.tsx"), name: "Button", usage: { props: { variant: "ghost", size: 2 }, children: "Go" } });
});

test("an import is followed through a tsconfig path and an index file", () => {
  const at = project({
    "tsconfig.json": '{ "compilerOptions": { "paths": { "@/*": ["./src/*"], }, } } // comments and commas',
    "src/ui/index.ts": 'export { default as Card } from "./Card";\nexport * from "./Tag";',
    "src/ui/Card.tsx": "export default function Card() {}",
    "src/ui/Tag.tsx": "export const Tag = () => null;",
  });
  const text = 'import { Card, Tag } from "@/ui";';
  expect(find(at("src/App.tsx"), text, 0, 10)).toEqual({ file: at("src/ui/Card.tsx"), name: "default" });
  expect(find(at("src/App.tsx"), text, 0, 16)).toEqual({ file: at("src/ui/Tag.tsx"), name: "Tag" });
});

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

test("the other props of a usage, as code that stands at the top of the file", () => {
  const at = project({ "Card.tsx": "export const Card = () => null;" });
  const text = `import { Card } from "./Card";
import { articles, type Article } from "./data";
const FEATURED = { title: "One" };
export const Page = ({ user }) => {
  const [open, setOpen] = useState(true);
  const first = articles[0] as Article;
  const { title: heading } = first;
  return <>
    <Card article={FEATURED} on={() => setOpen(false)} open={open} size={2} />
    <Card article={first} heading={heading} tags={["a", 'b']} user={user} style={{ color: \`x\${user.color}\` }} />
    {articles.map((article, i) => <Card key={i} article={article} n={i + 1} />)}
    {articles.map(({ title }) => <Card title={title} />)}
  </>;
};`;
  const code = (line: number) => find(at("App.tsx"), text, line, text.split("\n")[line]!.indexOf("Card") + 1)?.usage?.code;
  expect(code(8)).toEqual({ article: "(FEATURED)", on: "{ const [open, setOpen] = useState(true);\nreturn (() => setOpen(false)); }", open: "{ const [open, setOpen] = useState(true);\nreturn (open); }" });
  expect(code(9)).toEqual({
    article: "{ const first = articles[0] as Article;\nreturn (first); }",
    heading: "{ const first = articles[0] as Article;\nconst { title: heading } = first;\nreturn (heading); }",
    tags: `(["a", 'b'])`,
  });
  expect(code(10)).toEqual({ article: "{ const article = (articles)[0];\nreturn (article); }", n: "{ const i = 0;\nreturn (i + 1); }" });
  expect(code(11)).toEqual({ title: "{ const { title } = (articles)[0];\nreturn (title); }" });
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

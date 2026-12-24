import { expect, test } from "vitest";
import { examples } from "../src/examples.ts";
import { tokens } from "../src/highlight.ts";
import { elementAt, find, near, propsOf, samples } from "../src/read.ts";
import { elements, ready, WRAPPER } from "../src/run.ts";

const { hover, side, setup } = examples;
const at = (file: string, text: string, word: string) => hover.files[file]!.indexOf(text) + text.indexOf(word);

test("props, and a sample for each variant", () => {
  const props = propsOf(hover.files["Button.tsx"]!, "Button");
  expect(props.map((p) => [p.name, p.kind, p.optional])).toEqual([["kind", "choice", false], ["busy", "boolean", true], ["children", "text", false]]);
  expect(samples(props, "Button")).toEqual([{ kind: "primary", children: "Primary" }, { kind: "quiet", children: "Quiet" }, { kind: "danger", children: "Danger" }]);
  expect(samples(props, "Button", { kind: "quiet", busy: true })).toEqual([{ kind: "quiet", busy: true, children: "Button" }]);
  expect(propsOf(setup.files["Price.tsx"]!, "Price")).toEqual([{ name: "amount", kind: "number", optional: false }]);
});

test("what is at the mouse and at the cursor", () => {
  expect(find(hover.files, "Button.tsx", at("Button.tsx", "const Button", "Button") + 2)).toMatchObject({ file: "Button.tsx", name: "Button", usage: undefined });
  expect(find(hover.files, "Checkout.tsx", at("Checkout.tsx", '<Button kind="danger"', "Button"))).toMatchObject({ file: "Button.tsx", usage: '<Button kind="danger">Empty the cart</Button>' });
  expect(find(hover.files, "Button.tsx", at("Button.tsx", "type ButtonProps", "ButtonProps"))).toBeUndefined();
  expect(find(setup.files, "Price.tsx", setup.files["Price.tsx"]!.indexOf("Shop }"))).toBeUndefined();
  expect(elementAt("<A b={() => { x > 1 }}><B /></A> <C />", 1)).toBe("<A b={() => { x > 1 }}><B /></A>");
  expect(near(side.files, "Rating.tsx", 400)).toEqual({ file: "Rating.tsx", name: "Rating" });
});

test("every example draws what it should", async () => {
  await ready();
  expect(elements(hover.files, { file: "Button.tsx", name: "Button" }).all).toHaveLength(3);
  const used = elements(hover.files, { file: "Button.tsx", name: "Button", from: "Checkout.tsx", usage: '<Button kind="danger">Empty the cart</Button>' });
  expect(used.all.map((v) => v.props)).toEqual([{ kind: "danger", children: "Empty the cart" }]);
  expect(used.css).toContain(".danger");
  expect(elements(side.files, { file: "Rating.tsx", name: "Rating" }).all).toHaveLength(3);
  expect(() => elements({ ...hover.files, "Button.tsx": "export const Button = (" }, { file: "Button.tsx", name: "Button" })).toThrow();
  const wrapped = elements({ ...setup.files, ...setup.setup }, { file: "Price.tsx", name: "Price" }).all[0]!;
  expect(typeof wrapped.type).toBe("function");
  expect(Object.keys(setup.setup!)).toEqual([WRAPPER]);
});

test("colors lose nothing of a source", () => {
  for (const { files } of Object.values(examples)) for (const [file, text] of Object.entries(files)) expect(tokens(text, file).map((t) => t[1]).join("")).toBe(text);
});

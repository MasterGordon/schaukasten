import { expect, test } from "vitest";
import { docOf, examplesOf } from "../src/doc.ts";

test("a range in words or in tags", () => {
  const range = (comment: string, ...tags: [string, string][]) => { const { min, max } = docOf(comment, tags.map(([name, text]) => ({ name, text }))); return [min, max]; };
  expect(range("From 1-3")).toEqual([1, 3]);
  expect(range("1 to 10, higher is better")).toEqual([1, 10]);
  expect(range("0..5")).toEqual([0, 5]);
  expect(range("between -10 and 40 degrees")).toEqual([-10, 40]);
  expect(range("0.5 – 2.5")).toEqual([0.5, 2.5]);
  expect(range("Stars out of 5")).toEqual([1, 5]);
  expect(range("", ["minimum", "2"], ["max", "8"])).toEqual([2, 8]);
  for (const none of ["Since 2024-12-24", "The 3 best", "See RFC 10-20-30", "Version 1.2.3-4", ""]) expect(range(none)).toEqual([undefined, undefined]);
});
test("examples are values of the prop's type; code is not", () => {
  const doc = docOf("The name", [{ name: "example", text: '"Riverside Lodge"' }, { name: "example", text: "Hilltop Inn" }, { name: "example", text: "<Teaser />" }]);
  expect(doc.note).toBe("The name");
  expect(examplesOf(doc, "string")).toEqual(["Riverside Lodge", "Hilltop Inn"]);
  expect(examplesOf(doc, "number")).toBeUndefined();
  expect(examplesOf(docOf("", [{ name: "example", text: '["a", "b"]' }]), "array")).toEqual([["a", "b"]]);
});

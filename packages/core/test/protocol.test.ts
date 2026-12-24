import { expect, test } from "vitest";
import { decoder, encode } from "../src/protocol.ts";

test("answers survive any split of the stream", () => {
  const stream = Buffer.concat([encode({ kind: "log", message: "héllo" }), encode({ kind: "frame", id: 1, name: "A", width: 2, height: 3 }, Buffer.from([1, 2, 3])), encode({ kind: "none", id: 2 })]);
  for (let size = 1; size <= stream.length; size++) {
    const got: unknown[] = [];
    const read = decoder((h, p) => got.push([h.kind, [...p]]));
    for (let i = 0; i < stream.length; i += size) read(stream.subarray(i, i + size));
    expect(got).toEqual([["log", []], ["frame", [1, 2, 3]], ["none", []]]);
  }
});

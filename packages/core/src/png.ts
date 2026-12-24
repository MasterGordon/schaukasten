import { inflateSync } from "node:zlib";

/** Whether an 8-bit RGB or RGBA picture, as Chrome writes them, is one color all over: nothing to see. */
export const blank = (png: Buffer) => {
  const width = png.readUInt32BE(16), size = png[25] === 6 ? 4 : 3, row = width * size;
  const parts: Buffer[] = [];
  for (let at = 8; at < png.length; ) {
    const length = png.readUInt32BE(at);
    if (png.toString("latin1", at + 4, at + 8) === "IDAT") parts.push(png.subarray(at + 8, at + 8 + length));
    at += length + 12;
  }
  const data = inflateSync(Buffer.concat(parts));
  let above = Buffer.alloc(row);
  for (let at = 0, first: Buffer | undefined; at < data.length; at += row + 1) {
    const filter = data[at]!, line = Buffer.from(data.subarray(at + 1, at + 1 + row));
    for (let i = 0; i < row; i++) {
      const a = i < size ? 0 : line[i - size]!, b = above[i]!, c = i < size ? 0 : above[i - size]!;
      const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
      line[i] = line[i]! + [0, a, b, (a + b) >> 1, pa <= pb && pa <= pc ? a : pb <= pc ? b : c][filter]!;
      if (i === size - 1) first ??= Buffer.from(line.subarray(0, size));
      if (first && line[i] !== first[i % size]) return false;
    }
    above = line;
  }
  return true;
};

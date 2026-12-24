// The sidecar's protocol, for any editor. Requests are JSON lines on stdin. An answer on stdout is the length of its
// header (u32, little endian), the header as JSON, and the bytes the header counts: a PNG.
export type Size = { maxWidth: number; maxHeight: number; scale: number; /** A picture with more bytes comes as WebP instead of PNG. */ maxBytes?: number };
/** What is not saved: the text of every such file of the project, by path. */
export type Edits = Record<string, string>;
export type Request =
  /** A file opened: its components are rendered ahead. */
  | ({ op: "open"; path: string } & Size)
  /** What the position names: line and column from 0. live: frames until hide. */
  | ({ op: "show"; id: number; path: string; line: number; column: number; edits?: Edits; live?: boolean } & Size)
  /** The pointer over a live preview, in the picture's coordinates. */
  | { op: "pointer"; type: "move" | "click" | "leave"; x: number; y: number }
  | { op: "hide"; id?: number }
  /** A panel follows a position: the component there or around it, else the last one. Answered now and after every change
   *  of a file. Without a path it stops. */
  | { op: "panel"; path?: string; line?: number; column?: number; edits?: Edits }
  /** The panel's page could not show what it was asked to: answered with why, or with reload. */
  | { op: "unloaded" };

export type Header = { bytes: number } & (
  | { kind: "frame"; id: number; name: string; width: number; height: number }
  /** Nothing to preview: no component there, or one that draws nothing. */
  | { kind: "none"; id: number }
  | { kind: "error"; id: number; name?: string; message: string }
  | ({ kind: "panel" } & Panel)
  | { kind: "log"; message: string }
);
/** For a frame in the editor: the page to load and the message to post to it. Nothing but the kind: no component there. */
export type Panel = { address?: string; ask?: { file: string; name: string; label: string }; reload?: boolean; error?: string };

type Unsized<T> = T extends unknown ? Omit<T, "bytes"> : never;
export const encode = (header: Unsized<Header>, payload?: Uint8Array) => {
  const line = Buffer.from(JSON.stringify({ ...header, bytes: payload?.length ?? 0 }));
  const size = Buffer.alloc(4);
  size.writeUInt32LE(line.length);
  return Buffer.concat(payload ? [size, line, payload] : [size, line]);
};

export const decoder = (receive: (header: Header, payload: Buffer) => void) => {
  let rest: Buffer = Buffer.alloc(0);
  return (chunk: Buffer) => {
    rest = rest.length ? Buffer.concat([rest, chunk]) : chunk;
    for (;;) {
      if (rest.length < 4) return;
      const at = 4 + rest.readUInt32LE(0);
      if (rest.length < at) return;
      const header: Header = JSON.parse(rest.toString("utf8", 4, at));
      if (rest.length < at + header.bytes) return;
      const payload = rest.subarray(at, at + header.bytes);
      rest = rest.subarray(at + header.bytes);
      receive(header, payload);
    }
  };
};

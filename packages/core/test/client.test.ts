import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, dirname, join } from "node:path";
import { expect, test } from "vitest";
import { nodesOf } from "../src/client.ts";

const windows = process.platform === "win32", name = windows ? "node.exe" : "node";

test("a Node that only a version manager knows, after those on the PATH", () => {
  const home = mkdtempSync(join(tmpdir(), "schaukasten-home-"));
  const put = (dir: string) => { const at = join(home, dir, name); mkdirSync(dirname(at), { recursive: true }); writeFileSync(at, ""); return at; };
  try {
    const own = put("own"), fnm = put(windows ? "fnm/aliases/default" : ".local/share/fnm/aliases/default/bin");
    const nvm = windows ? [] : [put(".nvm/versions/node/v24.10.0/bin"), put(".nvm/versions/node/v24.9.0/bin")];
    const env = { PATH: [join(home, "nothing"), join(home, "own")].join(delimiter), APPDATA: home };
    expect(nodesOf(env, home).filter((f) => f.startsWith(home))).toEqual([own, fnm, ...nvm]);
  } finally { rmSync(home, { recursive: true, force: true }); }
});

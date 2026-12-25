// Starts a sidecar and talks to it. Nothing here knows an editor, and nothing heavy is imported.
import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, realpathSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { delimiter, dirname, join } from "node:path";
import { decoder, type Edits, type Header, type Panel, type Size } from "./protocol.ts";
export type { Panel };

/** The project a file is shown by: the nearest folder above it with a setup in .schaukasten, else its package. */
export const projectOf = (file: string) => {
  let own: string | undefined;
  for (let dir = dirname(file); dir !== dirname(dir); dir = dirname(dir)) {
    // One with nothing but the check's pictures sets nothing up.
    if (["config.ts", "setup.ts", "wrapper.tsx", "fixtures"].some((f) => existsSync(join(dir, ".schaukasten", f)))) return dir;
    if (existsSync(join(dir, "package.json"))) own ??= dir;
    if (existsSync(join(dir, ".git"))) break;
  }
  return own;
};

/** Every Node there may be, the likeliest first. An editor started from the desktop often has a PATH without the one a
 *  version manager adds in a shell, so also where those keep theirs. */
export const nodesOf = (env = process.env, home = homedir()) => {
  const windows = process.platform === "win32", data = env.XDG_DATA_HOME || join(home, ".local/share"), nvm = join(env.NVM_DIR || join(home, ".nvm"), "versions/node");
  const newest = (dir: string) => { try { return readdirSync(dir).sort((a, b) => b.localeCompare(a, "en", { numeric: true })).map((v) => join(dir, v)); } catch { return []; } };
  const fnm = [env.FNM_DIR, join(data, "fnm"), join(home, ".fnm"), join(home, "Library/Application Support/fnm"), env.APPDATA && join(env.APPDATA, "fnm")].filter((d) => !!d) as string[];
  return [...new Set([
    ...(env.PATH ?? env.Path ?? "").split(delimiter).filter(Boolean),
    ...fnm.map((d) => join(d, "aliases/default", windows ? "" : "bin")),
    ...(windows ? [join(env.ProgramFiles || "C:\\Program Files", "nodejs")] : [
      ...newest(nvm).map((d) => join(d, "bin")),
      join(env.VOLTA_HOME || join(home, ".volta"), "bin"), join(env.MISE_DATA_DIR || join(data, "mise"), "shims"), join(env.ASDF_DATA_DIR || join(home, ".asdf"), "shims"), join(home, ".nodenv/shims"),
      "/opt/homebrew/bin", "/usr/local/bin", "/usr/bin",
    ]),
  ])].map((d) => join(d, windows ? "node.exe" : "node")).filter((f) => existsSync(f));
};

let node: string | undefined;
/** The user's own Node if it is new enough, else what runs this. Native modules a project's Vite plugins load, such as
 *  sharp, can crash in an editor's Electron. */
export const findNode = () => {
  if (node) return node;
  return (node = nodesOf().find((f) => {
    const [major = 0, minor = 0] = (/^v(\d+)\.(\d+)/.exec(spawnSync(f, ["--version"], { encoding: "utf8", timeout: 3000, windowsHide: true }).stdout ?? "") ?? []).slice(1).map(Number);
    // 22.18 is the first to load .schaukasten/config.ts as it is.
    return major > 22 || (major === 22 && minor >= 18);
  }) ?? process.execPath);
};
/** Why a process is gone. Windows has no signals: a crash is a large code there. */
const ended = (what: string, code: number | null, signal: NodeJS.Signals | null) => {
  if (!signal && (code ?? 0) <= 255) return `${what} ended (${code})`;
  return `${what} crashed (${signal ?? code}).` + (findNode() === process.execPath ? " No Node.js 22.18 or newer was found, and some projects crash the editor's own: install Node.js, then restart the editor." : "");
};

/** A command that runs the CLI from any shell, with nothing installed: a script in the tools folder. */
const launcher = (cli: string, tools: string, env: Record<string, string>) => {
  mkdirSync(tools, { recursive: true });
  // Version managers put a link on the PATH that is gone with the shell.
  const run = realpathSync(findNode()), all = { ELECTRON_RUN_AS_NODE: "1", SCHAUKASTEN_TOOLS: tools, ...env };
  const windows = process.platform === "win32", at = join(tools, windows ? "schaukasten.cmd" : "schaukasten");
  const quoted = (s: string) => "'" + s.replaceAll("'", "'\\''") + "'";
  writeFileSync(at, windows
    ? ["@echo off", "setlocal", "chcp 65001 >nul", ...Object.entries(all).map(([k, v]) => `set "${k}=${v.replaceAll("%", "%%")}"`), `"${run.replaceAll("%", "%%")}" "${cli.replaceAll("%", "%%")}" %*`, ""].join("\r\n")
    : ["#!/bin/sh", ...Object.entries(all).map(([k, v]) => `export ${k}=${quoted(v)}`), `exec ${quoted(run)} ${quoted(cli)} "$@"`, ""].join("\n"), { mode: 0o755 });
  return /[^\w./\\:-]/.test(at) ? (windows ? `"${at}"` : quoted(at)) : at;
};

export type Setup = { /** dist/cli.js */ cli: string; project: string; tools: string; env?: Record<string, string>; signal?: AbortSignal; progress?: (done: number, of: number) => void };
/** Checks a project: the prompt that has a coding agent set it up, or why it cannot be shown at all. */
export const setup = ({ cli, project, tools, env = {}, signal, progress }: Setup) => new Promise<{ ok: boolean; text: string }>((done, fail) => {
  const command = launcher(cli, tools, env);
  const child = spawn(findNode(), [cli, "init", project, "--sample", "150", "--progress"], {
    stdio: ["ignore", "pipe", "pipe"], windowsHide: true, signal, env: { ...process.env, ELECTRON_RUN_AS_NODE: "1", SCHAUKASTEN_TOOLS: tools, SCHAUKASTEN_COMMAND: command, ...env },
  });
  const out: Buffer[] = [];
  let said = "";
  child.stdout.on("data", (d) => out.push(d));
  child.stderr.on("data", (d) => {
    const at = [...String(d).matchAll(/^(\d+)\/(\d+)$/gm)].at(-1);
    if (at) progress?.(Number(at[1]), Number(at[2])); else said = (said + d).slice(-2000);
  });
  child.on("error", fail);
  child.on("close", (code, signal) => { const text = Buffer.concat(out).toString().trimEnd(); done({ ok: code === 0, text: text || said || ended("the check", code, signal) }); });
});

export type Preview = { kind: "frame"; name: string; width: number; height: number; image: Buffer } | { kind: "none" } | { kind: "error"; name?: string; message: string };
export type Options = {
  /** dist/sidecar.js */
  sidecar: string;
  /** The package whose components show: the folder with its package.json. */
  project: string;
  /** Where what is fetched once is kept; without it nothing is fetched. */
  tools?: string;
  env?: NodeJS.ProcessEnv;
  log?: (line: string) => void;
  exited?: () => void;
  /** What a panel shows, now and after every change. */
  panel?: (p: Panel) => void;
};

export class Client {
  private child: ChildProcess;
  private asks = 0;
  private waiting = new Map<number, (p: Preview) => void>();
  private onPanel?: (p: Panel) => void;
  constructor({ sidecar, project, tools, env, log, exited, panel }: Options) {
    this.onPanel = panel;
    this.child = spawn(findNode(), [sidecar, project, ...(tools ? [tools] : [])], { stdio: ["pipe", "pipe", "pipe"], windowsHide: true, env: { ...process.env, ...env } });
    this.child.stdout!.on("data", decoder((h, payload) => this.receive(h, payload, log)));
    this.child.stderr!.on("data", (d) => log?.(String(d).trimEnd()));
    this.child.stdin!.on("error", () => {});
    const gone = (why: string) => {
      for (const done of this.waiting.values()) done({ kind: "error", message: why });
      this.waiting.clear();
      exited?.();
    };
    this.child.on("error", (e) => gone(e.message));
    this.child.on("exit", (code, signal) => gone(ended("the preview process", code, signal)));
  }
  private receive(h: Header, image: Buffer, log?: (line: string) => void) {
    if (h.kind === "log") return log?.(h.message);
    if (h.kind === "panel") return this.onPanel?.(h);
    this.waiting.get(h.id)?.(h.kind === "frame" ? { ...h, image } : h);
    this.waiting.delete(h.id);
  }
  private send(message: object) { this.child.stdin!.write(JSON.stringify(message) + "\n"); }
  open(path: string, size: Size) { this.send({ op: "open", path, ...size }); }
  show(at: { path: string; line: number; column: number; edits?: Edits }, size: Size): Promise<Preview> {
    const id = ++this.asks;
    return new Promise((done) => {
      // A later show takes an earlier one's place in the sidecar, which then leaves it unanswered.
      for (const [other, end] of this.waiting) { end({ kind: "none" }); this.waiting.delete(other); }
      this.waiting.set(id, done);
      this.send({ op: "show", id, ...at, ...size });
    });
  }
  panel(at: { path?: string; line?: number; column?: number; edits?: Edits } = {}) { this.send({ op: "panel", ...at }); }
  unloaded() { this.send({ op: "unloaded" }); }
  dispose() { this.child.stdin!.end(); }
}

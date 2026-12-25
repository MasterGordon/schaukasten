// A real VS Code with the packaged extension, without a window, driven over its debugging port.
import { execFileSync, spawn } from "node:child_process";
import { existsSync, globSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

const env = process.env;
/** VS Code's program; SCHAUKASTEN_CODE names another. */
export const findCode = () => [
  env.SCHAUKASTEN_CODE, "/usr/share/code/code", "/Applications/Visual Studio Code.app/Contents/MacOS/Electron",
  join(env.LOCALAPPDATA ?? "", "Programs/Microsoft VS Code/Code.exe"), join(env.PROGRAMFILES ?? "", "Microsoft VS Code/Code.exe"),
].find((f) => f && existsSync(f));

export const sleep = (ms: number) => new Promise<void>((done) => setTimeout(done, ms));
const until = async <T>(what: string, ms: number, get: () => T | undefined | Promise<T | undefined>): Promise<T> => {
  for (const end = performance.now() + ms; performance.now() < end; await sleep(25)) {
    const got = await Promise.resolve().then(get).catch(() => undefined);
    if (got) return got;
  }
  throw new Error(what + ": not within " + ms + " ms");
};

export type Hover = {
  text: string;
  /** The picture: its size on screen and how much of it has each color, as #rgb. */
  image?: { width: number; height: number; colors: Record<string, number> };
  ms: number;
};

export const launch = async (project: string, scratch: string, vsix: string, settings: object = {}) => {
  const code = findCode()!;
  const user = join(scratch, "user"), extensions = join(scratch, "extensions");
  mkdirSync(join(user, "User"), { recursive: true });
  writeFileSync(join(user, "User/settings.json"), JSON.stringify({
    "security.workspace.trust.enabled": false, "workbench.startupEditor": "none", "telemetry.telemetryLevel": "off", "update.mode": "none",
    "extensions.autoUpdate": false, "chat.disableAIFeatures": true, "files.simpleDialog.enable": true, "editor.minimap.enabled": false,
    "editor.quickSuggestions": { other: "off", comments: "off", strings: "off" }, "editor.suggestOnTriggerCharacters": false, "window.titleBarStyle": "custom", ...settings,
  }));
  const dirs = ["--user-data-dir", user, "--extensions-dir", extensions];
  const root = process.platform === "darwin" ? join(dirname(code), "../Resources/app") : globSync("{resources/app,*/resources/app}", { cwd: dirname(code) }).map((f) => join(dirname(code), f))[0]!;
  execFileSync(code, [join(root, "out/cli.js"), ...dirs, "--install-extension", vsix, "--force"], { env: { ...env, ELECTRON_RUN_AS_NODE: "1" }, stdio: "pipe" });
  const child = spawn(code, [
    ...dirs, project, "--remote-debugging-port=0", "--password-store=basic", "--use-mock-keychain", "--skip-welcome", "--disable-updates", "--disable-gpu",
    ...(process.platform === "linux" ? ["--ozone-platform=headless"] : []), ...(process.getuid?.() === 0 ? ["--no-sandbox"] : []),
  ], { stdio: "pipe", env: { ...env, ELECTRON_RUN_AS_NODE: undefined, FORCE_COLOR: "1" } });
  let output = "";
  for (const s of [child.stdout, child.stderr]) s.on("data", (d) => { output += d; });

  const targets = async () => {
    const port = readFileSync(join(user, "DevToolsActivePort"), "utf8").split("\n")[0];
    return (await (await fetch(`http://127.0.0.1:${port}/json`)).json()) as { type: string; url: string; webSocketDebuggerUrl: string }[];
  };
  const attach = async (url: string) => {
    const socket = new WebSocket(url);
    await new Promise((done, fail) => { socket.onopen = done; socket.onerror = fail; });
    let asks = 0;
    const waiting = new Map<number, (r: any) => void>();
    socket.onmessage = (e) => { const m = JSON.parse(String(e.data)); waiting.get(m.id)?.(m.result ?? m.error); waiting.delete(m.id); };
    const send = (method: string, params: object = {}) => new Promise<any>((done) => { waiting.set(++asks, done); socket.send(JSON.stringify({ id: asks, method, params })); });
    const runIn = (contextId?: number) => async <T>(fn: (...args: any[]) => T, ...args: unknown[]): Promise<Awaited<T>> => {
      const r = await send("Runtime.evaluate", { contextId, expression: `(${fn})(...${JSON.stringify(args)})`, returnByValue: true, awaitPromise: true });
      if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
      return r.result?.value;
    };
    return { socket, send, runIn };
  };
  const target = await until("VS Code's window", 30_000, async () => (await targets()).find((t) => t.type === "page" && t.url.includes("workbench")))
    .catch((e) => { child.kill(); throw new Error(e.message + "\n" + output.slice(-2000)); });
  const { socket, send, runIn } = await attach(target.webSocketDebuggerUrl), run = runIn();
  /** Runs in the panel's page, or in the one with its controls, whatever process either is in by now. */
  const inside = async <T>(part: "page" | "controls", fn: (...args: any[]) => T, ...args: unknown[]): Promise<Awaited<T>> => {
    const at = (await targets()).find((t) => (part === "page" ? /^http:\/\/127\.0\.0\.1:\d+\//.test(t.url) : t.url.startsWith("vscode-webview://")));
    if (!at) throw new Error("no " + part + " in " + JSON.stringify((await targets()).map((t) => t.type + " " + t.url.slice(0, 80))));
    const to = await attach(at.webSocketDebuggerUrl);
    try {
      if (part === "page") return await to.runIn()(fn, ...args);
      // The webview's own page is in a frame in there.
      const { frameTree } = await to.send("Page.getFrameTree");
      const { executionContextId } = await to.send("Page.createIsolatedWorld", { frameId: frameTree.childFrames[0].frame.id });
      return await to.runIn(executionContextId)(fn, ...args);
    } finally { to.socket.close(); }
  };
  // A window without a screen is tiny.
  await send("Emulation.setDeviceMetricsOverride", { width: 1400, height: 900, deviceScaleFactor: 1, mobile: false });
  await until("the editor area", 30_000, () => run(() => !!document.querySelector(".monaco-workbench .part.editor")));

  const mouse = (type: string, x: number, y: number, more = {}) => send("Input.dispatchMouseEvent", { type, x, y, ...more });
  const CTRL = process.platform === "darwin" ? 4 : 2;
  const key = async (name: string, modifiers = 0) => {
    const code = { Enter: 13, Escape: 27, F1: 112 }[name] ?? name.toUpperCase().charCodeAt(0);
    for (const type of ["rawKeyDown", "keyUp"]) await send("Input.dispatchKeyEvent", { type, key: name, code: name.length === 1 ? "Key" + name.toUpperCase() : name, windowsVirtualKeyCode: code, modifiers });
  };
  /** Types into the box that opens files and runs commands. */
  const quick = async (text: string, wanted: string[], ms = 10_000) => {
    await key("p", CTRL);
    await until("the quick input", 5000, () => run(() => document.activeElement?.closest(".quick-input-widget") !== null));
    await send("Input.insertText", { text });
    await until("an entry for " + text, ms, () => run((wanted: string[]) => { const label = document.querySelector(".quick-input-list .monaco-list-row.focused")?.getAttribute("aria-label")?.replaceAll("\\", "/"); return label !== undefined && wanted.every((w) => label.includes(w)); }, wanted));
    await key("Enter");
  };
  /** The middle of a word in the first line shown that has a text. */
  const place = (line: string, word: string) => until(`"${line}" in the editor`, 10_000, () => run((line, word) => {
    for (const row of document.querySelectorAll(".editor-instance .view-line")) {
      const text = row.textContent!.replaceAll(String.fromCharCode(160), " "), start = text.indexOf(line);
      if (start < 0) continue;
      let skip = start + line.indexOf(word);
      const walker = document.createTreeWalker(row, NodeFilter.SHOW_TEXT);
      while (walker.nextNode()) {
        const node = walker.currentNode as Text;
        if (skip >= node.length) { skip -= node.length; continue; }
        const range = document.createRange();
        range.setStart(node, skip);
        range.setEnd(node, Math.min(node.length, skip + word.length));
        const box = range.getBoundingClientRect();
        return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
      }
    }
    return undefined;
  }, line, word));
  const shown = () => run(async () => {
    const hover = [...document.querySelectorAll<HTMLElement>(".monaco-resizable-hover .monaco-hover")].find((h) => h.getBoundingClientRect().width > 0);
    if (!hover) return;
    const img = [...hover.querySelectorAll("img")].find((i) => i.src.startsWith("data:image/"));
    if (!img) return { text: hover.innerText.replaceAll(String.fromCharCode(160), " ") };
    if (!img.complete) return;
    const box = img.getBoundingClientRect(), canvas = new OffscreenCanvas(img.naturalWidth, img.naturalHeight), context = canvas.getContext("2d")!;
    context.drawImage(img, 0, 0);
    const { data } = context.getImageData(0, 0, canvas.width, canvas.height), colors: Record<string, number> = {};
    for (let i = 0; i < data.length; i += 4) { const c = "#" + [0, 1, 2].map((k) => Math.round(data[i + k]! / 17).toString(16)).join(""); colors[c] = (colors[c] ?? 0) + 1; }
    for (const c in colors) colors[c]! /= data.length / 4;
    return { text: hover.innerText.replaceAll(String.fromCharCode(160), " "), image: { width: Math.round(box.width), height: Math.round(box.height), colors } };
  });

  const log = () => globSync("logs/*/window*/exthost/*.schaukasten-vscode/*.log", { cwd: user }).map((f) => readFileSync(join(user, f), "utf8")).join("");

  return {
    run, send, key, sleep, until,
    /** Pastes over the open file and saves it. */
    inside, mouse,
    /** Clicks what a selector finds in the panel's page, with the mouse. */
    click: async (selector: string) => {
      const middle = (s: string) => { const q = document.querySelector(s)!.getBoundingClientRect(); return [q.x, q.y, q.width / 2, q.height / 2]; };
      const [view, frame, at] = [await run(middle, "iframe.webview"), await inside("controls", middle, "#frame"), await inside("page", middle, selector)];
      const x = view[0]! + frame[0]! + at[0]! + at[2]!, y = view[1]! + frame[1]! + at[1]! + at[3]!;
      await mouse("mouseMoved", x, y);
      for (const type of ["mousePressed", "mouseReleased"]) await mouse(type, x, y, { button: "left", clickCount: 1 });
    },
    type: (text: string) => send("Input.insertText", { text }),
    paste: async () => { for (const k of ["a", "v", "s"]) { await key(k, CTRL); await sleep(300); } },
    command: (title: string) => quick(">" + title, [title]),
    open: async (file: string, line?: number | string) => { await quick(file + (line ? ":" + line : ""), [file.split("/").at(-1)!, file.split("/").slice(0, -1).join("/")], 40_000); await until(file + " in a tab", 10_000, () => run((name) => document.querySelector(".tab.active")?.textContent?.includes(name), file.split("/").at(-1)!)); },
    /** Moves the mouse to a word and waits for the hover to say what is wanted: a picture, unless told otherwise. */
    hover: async (line: string, word: string, wanted: (h: Omit<Hover, "ms">) => boolean = (h) => !!h.image, ms = 20_000): Promise<Hover> => {
      await mouse("mouseMoved", 700, 860);
      await until("the last hover to go", 5000, async () => (await shown()) === undefined);
      // VS Code asks only who is registered when the mouse arrives, and not again until it leaves the word.
      await until("the extension to start", 20_000, async () => log() !== "");
      await place(line, word);
      const began = performance.now();
      let last: unknown, moved = 0, nudges = 0;
      return until(`a hover on ${word}`, ms, async () => {
        // A move while VS Code is still starting is lost: once more when nothing shows.
        const got = await shown();
        if (!got && performance.now() - moved > 1500) {
          moved = performance.now();
          // Where it is now: the editor may still have been scrolling.
          const { x, y } = await place(line, word);
          await mouse("mouseMoved", x - 3, y); await mouse("mouseMoved", x + (nudges++ % 2), y);
        }
        last = got;
        return got && wanted(got) ? { ...got, ms: Math.round(performance.now() - began) } : undefined;
      }).catch(async (e) => { if (env.SCHAUKASTEN_SHOT) writeFileSync(env.SCHAUKASTEN_SHOT, Buffer.from((await send("Page.captureScreenshot", { format: "png" })).data, "base64")); throw new Error(e.message + "; it shows " + JSON.stringify(last)?.slice(0, 500)); });
    },
    /** Selects a word and types over it. */
    replace: async (line: string, word: string, text: string) => {
      const { x, y } = await place(line, word);
      for (const clickCount of [1, 2]) for (const type of ["mousePressed", "mouseReleased"]) await mouse(type, x, y, { button: "left", clickCount });
      await send("Input.insertText", { text });
    },
    log,
    screenshot: async (to: string) => writeFileSync(to, Buffer.from((await send("Page.captureScreenshot", { format: "png" })).data, "base64")),
    close: async () => {
      const gone = new Promise((done) => child.once("exit", done));
      child.kill();
      await Promise.race([gone, sleep(5000)]);
      socket.close();
      await sleep(500);
      rmSync(scratch, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
    },
  };
};
export type Code = Awaited<ReturnType<typeof launch>>;

// A headless Chrome over its debugging pipe, with several pages. It reaches 127.0.0.1 and nothing else.
import { spawn, type ChildProcess } from "node:child_process";
import { existsSync } from "node:fs";
import { join } from "node:path";

const env = process.env;
/** Chrome, or what is built from it, where it installs itself. SCHAUKASTEN_CHROME names another. */
export const findChrome = () =>
  [
    env.SCHAUKASTEN_CHROME,
    ...(process.platform === "darwin"
      ? ["Google Chrome", "Chromium", "Microsoft Edge", "Brave Browser"].map((n) => `/Applications/${n}.app/Contents/MacOS/${n}`)
      : process.platform === "win32"
        ? [env.PROGRAMFILES, env["PROGRAMFILES(X86)"], env.LOCALAPPDATA].filter((d) => d !== undefined)
            .flatMap((d) => ["Google/Chrome/Application/chrome.exe", "Microsoft/Edge/Application/msedge.exe", "Chromium/Application/chrome.exe", "BraveSoftware/Brave-Browser/Application/brave.exe"].map((f) => join(d, f)))
        : (env.PATH ?? "").split(":").flatMap((d) =>
            ["chrome-headless-shell", "google-chrome-stable", "google-chrome", "chromium", "chromium-browser", "microsoft-edge", "brave", "brave-browser"].map((n) => join(d, n)))),
  ].find((f) => f && existsSync(f));

type Waiting = { resolve: (v: any) => void; reject: (e: Error) => void };

export class Browser {
  child?: ChildProcess;
  /** Why it is not there, or no longer. */
  gone?: Error;
  onGone = () => {};
  next = 0;
  waiting = new Map<number, Waiting>();
  pages = new Map<string, Page>();

  constructor(profile: string) {
    const binary = findChrome();
    if (!binary) { this.gone = new Error("no Chrome, Chromium, Edge or Brave found: install one, or say where it is (schaukasten.chrome in the settings, SCHAUKASTEN_CHROME for the command)"); return; }
    const child = this.child = spawn(binary, [
      "--headless", "--remote-debugging-pipe", "--no-first-run", "--no-proxy-server", "--password-store=basic",
      "--use-mock-keychain", "--hide-scrollbars", "--mute-audio", "--disable-gpu-vsync", "--disable-frame-rate-limit",
      "--disable-extensions", "--disable-background-networking", "--disable-component-update", "--disable-sync",
      "--force-color-profile=srgb", "--blink-settings=primaryHoverType=2,availableHoverTypes=2,primaryPointerType=4,availablePointerTypes=4",
      // A preview never reaches a real backend, on this machine or elsewhere.
      "--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE 127.0.0.1",
      // Chrome has no sandbox for root, whom containers often run as, and does not start without this.
      ...(process.getuid?.() === 0 ? ["--no-sandbox"] : []),
      "--user-data-dir=" + profile, "about:blank",
    ], { stdio: ["ignore", "ignore", "pipe", "pipe", "pipe"] });
    let said = "";
    child.stderr!.on("data", (d) => { said = (said + d).slice(-4000); }).on("error", () => {});
    const gone = (why: string) => {
      if (this.gone) return;
      this.gone = new Error(why);
      for (const { reject } of this.waiting.values()) reject(this.gone);
      this.waiting.clear();
      this.onGone();
    };
    child.on("error", (e) => gone(binary + " does not start: " + e.message));
    // What it said last can come after its end.
    child.on("exit", (code, signal) => setTimeout(() => {
      const lines = said.split("\n").map((l) => l.replace(/^\[[^\]]*\] ?/, "").trim()).filter(Boolean);
      gone(`${binary} ended (${signal ?? code})` + (lines.length ? ": " + (lines.find((l) => /sandbox|shared libraries/i.test(l)) ?? lines.at(-1)) : ""));
    }, 50));
    for (const pipe of [3, 4]) child.stdio[pipe]!.on("error", () => {});
    let parts: Buffer[] = [];
    (child.stdio[4] as any).on("data", (chunk: Buffer) => {
      let from = 0;
      for (let end = chunk.indexOf(0); end >= 0; end = chunk.indexOf(0, from)) {
        parts.push(chunk.subarray(from, end));
        this.receive(JSON.parse(Buffer.concat(parts).toString("utf8")));
        parts = [];
        from = end + 1;
      }
      if (from < chunk.length) parts.push(chunk.subarray(from));
    });
  }
  receive(m: any) {
    if (!m.id) return this.pages.get(m.sessionId)?.on[m.method]?.(m.params);
    const waiting = this.waiting.get(m.id);
    this.waiting.delete(m.id);
    if (m.error) waiting?.reject(new Error(m.error.message));
    else waiting?.resolve(m.result);
  }
  send(method: string, params: object = {}, sessionId?: string): Promise<any> {
    return new Promise((resolve, reject) => {
      if (this.gone) return reject(this.gone);
      this.waiting.set(++this.next, { resolve, reject });
      (this.child!.stdio[3] as any).write(JSON.stringify({ id: this.next, method, params, sessionId }) + "\0");
    });
  }
  async page(width: number, height: number) {
    const { targetId } = await this.send("Target.createTarget", { url: "about:blank" });
    const { sessionId } = await this.send("Target.attachToTarget", { targetId, flatten: true });
    const page = new Page(this, targetId, sessionId);
    this.pages.set(sessionId, page);
    await Promise.all([
      page.send("Page.enable"), page.send("Runtime.enable"), page.send("Network.enable"),
      page.send("Runtime.addBinding", { name: "__schaukastenReady" }),
      page.send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: false }),
      page.send("Emulation.setFocusEmulationEnabled", { enabled: true }),
    ]);
    return page;
  }
  kill() { this.child?.kill("SIGKILL"); }
}

export class Page {
  on: Record<string, (params: any) => void> = {};
  browser: Browser;
  targetId: string;
  sessionId: string;
  constructor(browser: Browser, targetId: string, sessionId: string) {
    this.browser = browser;
    this.targetId = targetId;
    this.sessionId = sessionId;
  }
  send(method: string, params: object = {}) { return this.browser.send(method, params, this.sessionId); }
  async call(fn: string, arg: unknown): Promise<any> {
    const r = await this.send("Runtime.evaluate", { expression: fn + "(" + JSON.stringify(arg) + ")", awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
    return r.result.value;
  }
  close() {
    this.browser.pages.delete(this.sessionId);
    this.browser.send("Target.closeTarget", { targetId: this.targetId }).catch(() => {});
  }
}

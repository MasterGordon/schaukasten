// The side panel: the component at the cursor, live. The page inside is the sidecar's; this one has the controls.
import { randomBytes } from "node:crypto";
import * as vscode from "vscode";
import type { Client, Panel } from "@schaukasten/core/client";

const html = (nonce: string) => `<!doctype html><html><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'nonce-${nonce}'; frame-src http://127.0.0.1:* http://localhost:* https:">
<style>
html, body { height: 100%; margin: 0; padding: 0; }
body { display: flex; flex-direction: column; font: var(--vscode-font-size) var(--vscode-font-family); color: var(--vscode-foreground); }
header { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 12px; padding: 6px 10px; border-bottom: 1px solid var(--vscode-panel-border); }
header b { margin-right: auto; }
label { display: flex; align-items: center; gap: 4px; }
select { background: var(--vscode-dropdown-background); color: var(--vscode-dropdown-foreground); border: 1px solid var(--vscode-dropdown-border); }
#why { margin: 0; padding: 6px 10px; background: var(--vscode-inputValidation-errorBackground); }
iframe { flex: 1; border: 0; }
[hidden] { display: none !important; }
</style></head><body>
<header><b id="name">Move the cursor to a component</b><span id="controls" style="display:contents"></span>
<label>Theme <select id="theme"><option value="">Project's</option><option value="light">Light</option><option value="dark">Dark</option></select></label></header>
<p id="why" hidden><span></span> <a href="#" id="prompt">Copy a setup prompt for your coding agent</a></p>
<iframe id="frame" hidden></iframe>
<script nonce="${nonce}">
const editor = acquireVsCodeApi(), $ = (id) => document.getElementById(id), frame = $("frame");
const state = { theme: "", picked: {}, ...editor.getState() };
let got, loaded = false, sent, slow, tried, failed;
const key = (of = got) => of?.ask && of.ask.file + " " + of.ask.name;
const why = (text, setup) => { $("why").hidden = !text; $("why").firstElementChild.textContent = text ?? ""; $("prompt").hidden = !setup; };
const show = () => {
  // Light like the hover, not what the editor is.
  frame.style.colorScheme = state.theme || "light";
  if (!got?.ask || !loaded) return;
  const ask = { ...got.ask, theme: state.theme || undefined, picked: state.picked[key()] }, text = JSON.stringify(ask);
  // The same again would only lose what was typed and opened in it.
  if (text === sent) return;
  sent = text;
  clearTimeout(slow);
  slow = setTimeout(() => { frame.style.opacity = 0.4; }, 150);
  frame.contentWindow.postMessage(ask, new URL(frame.src).origin);
};
const change = () => { editor.setState(state); show(); };
const load = () => { loaded = false; sent = undefined; frame.hidden = false; frame.src = got.address; };
const controls = (of) => {
  const picked = state.picked[key()] ?? {};
  $("controls").replaceChildren(...of.map(({ name, choices }) => {
    const label = document.createElement("label"), input = document.createElement(choices ? "select" : "input");
    const pick = (value) => { const next = { ...state.picked[key()] }; if (value === undefined) delete next[name]; else next[name] = value; state.picked[key()] = next; change(); };
    if (choices) {
      input.append(new Option("–", ""), ...choices.map((c, i) => new Option(c, i)));
      input.value = choices.indexOf(picked[name]) < 0 ? "" : choices.indexOf(picked[name]);
      input.onchange = () => pick(input.value === "" ? undefined : choices[input.value]);
    } else {
      input.type = "checkbox";
      input.checked = picked[name] === true;
      input.onchange = () => pick(input.checked || undefined);
    }
    input.dataset.prop = name;
    label.append(name + " ", input);
    return label;
  }));
};
$("theme").value = state.theme;
$("theme").onchange = () => { state.theme = $("theme").value; change(); };
$("prompt").onclick = (e) => { e.preventDefault(); editor.postMessage("prompt"); };
let drawn;
addEventListener("message", ({ source, data }) => {
  if (source === frame.contentWindow) {
    if (data.status === "ready") { loaded = true; why(data.problems[0]); return show(); }
    if (data.status === "key") return void dispatchEvent(new KeyboardEvent("keydown", { ...data.key, bubbles: true, cancelable: true }));
    // Maybe only its copy of the modules is old: the sidecar tries on a page of its own, and says why or to load again.
    if ((data.status === "unloaded" || data.status === "error") && tried !== sent) { tried = sent; failed = data.status; return editor.postMessage("unloaded"); }
    clearTimeout(slow);
    frame.style.opacity = "";
    const now = key() + JSON.stringify(data.controls);
    if (data.controls && now !== drawn) { drawn = now; controls(data.controls); }
    return why({ ok: undefined, error: data.message, broke: data.message, unloaded: data.message, empty: "It renders nothing that can be seen.", skip: "This is not a component." }[data.status], data.status === "error");
  }
  if (data.error) { clearTimeout(slow); frame.style.opacity = ""; return why(data.error, failed === "error"); }
  if (!data.ask) return;
  if (!data.reload) failed = undefined;
  const before = got;
  got = data;
  $("name").textContent = data.ask.label;
  if (key(before) !== key()) { drawn = undefined; $("controls").replaceChildren(); }
  if (data.reload || before?.address !== data.address) load(); else show();
});
editor.postMessage("ready");
</script></body></html>`;

export const createPanel = (clientOf: (file: string) => Client | undefined, follows: (d: vscode.TextDocument) => boolean, edits: () => Record<string, string>, copyPrompt: (file?: string) => void) => {
  let view: vscode.WebviewPanel | undefined, client: Client | undefined, file: string | undefined, fine = false, later: NodeJS.Timeout | undefined;
  const ask = (editor = vscode.window.activeTextEditor ?? vscode.window.visibleTextEditors.find((e) => e.document.fileName === file)) => {
    if (!view?.visible || !editor || !follows(editor.document)) return;
    const { document, selection: { active } } = editor, next = clientOf(document.fileName);
    if (!next) return;
    if (client !== next) client?.panel();
    client = next;
    file = document.fileName;
    client.panel({ path: file, line: active.line, column: active.character, edits: edits() });
  };
  const soon = () => { clearTimeout(later); later = setTimeout(ask, 120); };
  const subscriptions = [
    vscode.window.onDidChangeActiveTextEditor((e) => { if (e) soon(); }),
    vscode.window.onDidChangeTextEditorSelection((e) => { if (e.textEditor === vscode.window.activeTextEditor) soon(); }),
    vscode.workspace.onDidChangeTextDocument((e) => { if (e.document === vscode.window.activeTextEditor?.document) soon(); }),
    vscode.workspace.onDidSaveTextDocument(soon),
  ];
  return {
    open: () => {
      if (view) return view.reveal(undefined, true);
      view = vscode.window.createWebviewPanel("schaukasten", "Preview", { viewColumn: vscode.ViewColumn.Beside, preserveFocus: true }, { enableScripts: true, localResourceRoots: [] });
      view.webview.onDidReceiveMessage((m) => { if (m === "ready") ask(); else if (m === "unloaded") client?.unloaded(); else if (m === "prompt") copyPrompt(file); });
      view.onDidDispose(() => { client?.panel(); view = client = undefined; });
      view.webview.html = html(randomBytes(16).toString("hex"));
    },
    show: async (from: Client, p: Panel) => {
      if (from !== client || !view) return;
      fine = !p.error;
      // Where the project is on another machine, this forwards the port.
      const address = p.address && (await vscode.env.asExternalUri(vscode.Uri.parse(p.address))).toString(true);
      view?.webview.postMessage({ ...p, address });
    },
    /** A process ended, for a new setup say: the next one shows it. One that could not start waits for a change. */
    exited: (from: Client) => { if (from === client) { client = undefined; if (fine) { fine = false; soon(); } } },
    dispose: () => { clearTimeout(later); view?.dispose(); for (const s of subscriptions) s.dispose(); },
  };
};

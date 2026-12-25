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
#why { margin: 0; white-space: pre-wrap; overflow-wrap: anywhere; max-height: 40%; overflow: auto; flex-shrink: 0; padding: 6px 10px; background: var(--vscode-inputValidation-errorBackground); }
input:not([type=checkbox]) { width: 9em; padding: 1px 4px; font: inherit; background: var(--vscode-input-background); color: var(--vscode-input-foreground); border: 1px solid var(--vscode-input-border, var(--vscode-dropdown-border)); }
input::placeholder { color: var(--vscode-input-placeholderForeground); }
main { flex: 1; position: relative; overflow: hidden; }
iframe { position: absolute; border: 0; width: 100%; height: 100%; transform-origin: 0 0; }
[hidden] { display: none !important; }
</style></head><body>
<header><b id="name">Move the cursor to a component</b><span id="controls" style="display:contents"></span>
<label>Width <select id="width"><option value="">Panel's</option></select></label>
<label>Theme <select id="theme"><option value="">Project's</option><option value="light">Light</option><option value="dark">Dark</option></select></label></header>
<p id="why" hidden><span></span> <a href="#" id="prompt">Copy a setup prompt for your coding agent</a></p>
<main id="room"><iframe id="frame" hidden></iframe></main>
<script nonce="${nonce}">
const editor = acquireVsCodeApi(), $ = (id) => document.getElementById(id), frame = $("frame");
const state = { theme: "", width: "", picked: {}, ...editor.getState() };
let got, loaded = false, sent, slow, tried, failed;
const key = (of = got) => of?.ask && of.ask.file + " " + of.ask.name;
// While a file is being written its errors are only those of half a word: held back until it is saved.
let unsaved = false, held;
const why = (text, setup) => { held = text && [text, setup]; if (unsaved) text = undefined; $("why").hidden = !text; $("why").firstElementChild.textContent = text ?? ""; $("prompt").hidden = !setup; };
const show = () => {
  // Light like the hover, not what the editor is.
  frame.style.colorScheme = state.theme || "light";
  if (!got?.ask || !loaded) return;
  const ask = { ...got.ask, theme: state.theme || undefined, picked: state.picked[key()] }, text = JSON.stringify(ask);
  // The same again would only lose what was typed and opened in it.
  if (text === sent) return;
  sent = text;
  if (unsaved) held = undefined;
  clearTimeout(slow);
  slow = setTimeout(() => { frame.style.opacity = 0.4; }, 150);
  frame.contentWindow.postMessage(ask, new URL(frame.src).origin);
};
// As wide as asked for, or as what shows needs, and made smaller when the panel is not.
let wide = 0;
const fit = () => {
  const { clientWidth: w, clientHeight: h } = $("room"), to = Number(state.width) || Math.min(1600, Math.max(w, wide)), scale = Math.min(1, w / to);
  Object.assign(frame.style, { width: to + "px", height: h / scale + "px", left: Math.max(0, (w - to) / 2) + "px", transform: scale < 1 ? "scale(" + scale + ")" : "" });
};
new ResizeObserver(fit).observe($("room"));
const change = () => { editor.setState(state); wide = 0; fit(); show(); };
const load = () => { loaded = false; sent = undefined; frame.hidden = false; frame.src = got.address; };
const controls = (of) => {
  const picked = state.picked[key()] ?? {};
  $("controls").replaceChildren(...of.map(({ name, type, choices, min, max, is }) => {
    const label = document.createElement("label"), input = document.createElement(choices ? "select" : "input");
    const pick = (value) => { const next = { ...state.picked[key()] }; if (value === undefined) delete next[name]; else next[name] = value; state.picked[key()] = next; change(); };
    if (choices) {
      input.append(new Option("–", ""), ...choices.map((c, i) => new Option(c, i)));
      input.value = choices.indexOf(picked[name]) < 0 ? "" : choices.indexOf(picked[name]);
      input.onchange = () => pick(input.value === "" ? undefined : choices[input.value]);
    } else if (type !== "boolean") {
      // Empty, it is what it was without: shown in gray.
      input.type = type === "number" ? "number" : "text";
      input.step = "any";
      input.min = min ?? "";
      input.max = max ?? "";
      input.placeholder = is;
      input.value = picked[name] ?? "";
      let soon;
      input.oninput = () => { clearTimeout(soon); soon = setTimeout(() => pick(input.value === "" ? undefined : type === "number" ? input.valueAsNumber : input.value), 200); };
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
const widths = (of) => {
  $("width").replaceChildren(new Option("Panel's", ""), ...of.map(([name, px]) => new Option(name, px)));
  $("width").value = state.width;
  // One that is no longer there.
  if ($("width").selectedIndex < 0) { $("width").value = state.width = ""; editor.setState(state); fit(); }
};
$("width").onchange = () => { state.width = $("width").value; editor.setState(state); fit(); };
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
    if (data.wide > wide && !state.width) { wide = data.wide; fit(); }
    // Not drawn again while one is written in, for a time that went on say.
    const now = key() + JSON.stringify(data.controls?.map((c) => [c.name, c.type, c.choices, c.min, c.max]));
    if (data.controls && now !== drawn) { drawn = now; controls(data.controls); }
    return why({ ok: undefined, error: data.message, broke: data.message, unloaded: data.message, empty: "It renders nothing that can be seen.", skip: "This is not a component." }[data.status], data.status === "error");
  }
  if (data.widths) return widths(data.widths);
  const saved = unsaved && data.unsaved === false, before = got, asked = sent;
  unsaved = data.unsaved ?? unsaved;
  if (unsaved) $("why").hidden = true;
  if (data.error) { clearTimeout(slow); frame.style.opacity = ""; return why(data.error, failed === "error"); }
  if (!data.ask) return;
  if (!data.reload) failed = undefined;
  got = data;
  $("name").textContent = data.ask.label;
  if (key(before) !== key()) { wide = 0; fit(); drawn = undefined; $("controls").replaceChildren(); }
  if (data.reload || before?.address !== data.address) load(); else show();
  // Nothing new to try: what was held back is still so.
  if (saved && held && sent === asked) why(...held);
});
editor.postMessage("ready");
</script></body></html>`;

export const createPanel = (clientOf: (file: string) => Client | undefined, follows: (d: vscode.TextDocument) => boolean, edits: () => Record<string, string>, copyPrompt: (file?: string) => void) => {
  let view: vscode.WebviewPanel | undefined, client: Client | undefined, file: string | undefined, fine = false, later: NodeJS.Timeout | undefined;
  // Read by hand: VS Code adds the defaults to an object that is set, and they could not be left out.
  const widths = () => {
    const set = vscode.workspace.getConfiguration("schaukasten", file ? vscode.Uri.file(file) : undefined).inspect<Record<string, unknown>>("widths");
    const of = Object.entries(set?.workspaceFolderValue ?? set?.workspaceValue ?? set?.globalValue ?? set?.defaultValue ?? {});
    view?.webview.postMessage({ widths: of.filter(([, px]) => typeof px === "number" && px >= 1) });
  };
  const ask = (editor = vscode.window.activeTextEditor ?? vscode.window.visibleTextEditors.find((e) => e.document.fileName === file)) => {
    if (!view?.visible || !editor || !follows(editor.document)) return;
    const { document, selection: { active } } = editor, next = clientOf(document.fileName);
    if (!next) return;
    if (client !== next) client?.panel();
    client = next;
    if (file !== document.fileName) { file = document.fileName; widths(); }
    client.panel({ path: file, line: active.line, column: active.character, edits: edits() });
  };
  const soon = () => { clearTimeout(later); later = setTimeout(ask, 120); };
  const subscriptions = [
    vscode.window.onDidChangeActiveTextEditor((e) => { if (e) soon(); }),
    vscode.window.onDidChangeTextEditorSelection((e) => { if (e.textEditor === vscode.window.activeTextEditor) soon(); }),
    vscode.workspace.onDidChangeTextDocument((e) => { if (e.document !== vscode.window.activeTextEditor?.document) return; if (e.document.isDirty && follows(e.document)) view?.webview.postMessage({ unsaved: true }); soon(); }),
    vscode.workspace.onDidSaveTextDocument(soon),
    vscode.workspace.onDidChangeConfiguration((e) => { if (e.affectsConfiguration("schaukasten.widths")) widths(); }),
  ];
  return {
    open: () => {
      if (view) return view.reveal(undefined, true);
      view = vscode.window.createWebviewPanel("schaukasten", "Preview", { viewColumn: vscode.ViewColumn.Beside, preserveFocus: true }, { enableScripts: true, localResourceRoots: [] });
      view.webview.onDidReceiveMessage((m) => { if (m === "ready") { widths(); ask(); } else if (m === "unloaded") client?.unloaded(); else if (m === "prompt") copyPrompt(file); });
      view.onDidDispose(() => { client?.panel(); view = client = undefined; });
      view.webview.html = html(randomBytes(16).toString("hex"));
    },
    show: async (from: Client, p: Panel) => {
      if (from !== client || !view) return;
      fine = !p.error;
      // Where the project is on another machine, this forwards the port.
      const address = p.address && (await vscode.env.asExternalUri(vscode.Uri.parse(p.address))).toString(true);
      const unsaved = vscode.workspace.textDocuments.some((d) => d.isDirty && (d.fileName === file || d.fileName.replaceAll("\\", "/") === p.ask?.file));
      view?.webview.postMessage({ ...p, address, unsaved });
    },
    /** A process ended, for a new setup say: the next one shows it. One that could not start waits for a change. */
    exited: (from: Client) => { if (from === client) { client = undefined; if (fine) { fine = false; soon(); } } },
    dispose: () => { clearTimeout(later); view?.dispose(); for (const s of subscriptions) s.dispose(); },
  };
};

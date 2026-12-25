import { readdirSync, rmSync } from "node:fs";
import { basename, join } from "node:path";
import * as vscode from "vscode";
import { Client, findNode, projectOf, setup } from "@schaukasten/core/client";
import { createPanel } from "./panel.ts";

// VS Code cuts a hover's text at 100,000 characters, and the picture is part of it: 4 for every 3 bytes.
const SIZE = { maxWidth: 480, maxHeight: 280, scale: 2, maxBytes: 70_000 };
const LANGUAGES = [{ language: "typescriptreact", scheme: "file" }, { language: "javascriptreact", scheme: "file" }];

export const activate = (context: vscode.ExtensionContext) => {
  const log = vscode.window.createOutputChannel("Schaukasten", { log: true });
  const clients = new Map<string, Client>();
  const stop = () => { for (const c of clients.values()) c.dispose(); clients.clear(); };
  const tools = context.globalStorageUri.fsPath;
  const mockEnv = (): Record<string, string> => (vscode.workspace.getConfiguration("schaukasten").get("sampleDataModel") ? { SCHAUKASTEN_MOCK: "1" } : {});
  const chromeEnv = (): Record<string, string> => { const chrome = vscode.workspace.getConfiguration("schaukasten").get<string>("chrome"); return chrome ? { SCHAUKASTEN_CHROME: chrome } : {}; };
  const clientOf = (file: string) => {
    const project = projectOf(file);
    if (!project) return;
    let client = clients.get(project);
    if (!client) {
      const mine: Client = (client = new Client({
        project, sidecar: context.asAbsolutePath("dist/sidecar.js"), tools,
        // For when it is VS Code's own executable that runs it.
        env: { ELECTRON_RUN_AS_NODE: "1", ...chromeEnv(), ...mockEnv() },
        log: (line) => log.info(line),
        exited: () => { if (clients.get(project) === mine) clients.delete(project); panel.exited(mine); },
        panel: (p) => panel.show(mine, p),
      }));
      clients.set(project, client);
      log.info(project, "on", findNode());
    }
    return client;
  };
  const opened = (editor?: vscode.TextEditor) => {
    if (editor && vscode.languages.match(LANGUAGES, editor.document)) clientOf(editor.document.fileName)?.open(editor.document.fileName, SIZE);
  };

  const copyPrompt = async (file = vscode.window.activeTextEditor?.document.fileName) => {
    const project = file && projectOf(file);
    if (!project) return void vscode.window.showWarningMessage("Open a component of the project first.");
    const stopped = new AbortController();
    const got = await vscode.window.withProgress({ location: vscode.ProgressLocation.Notification, title: "Checking the components of " + basename(project), cancellable: true }, (progress, token) => {
      token.onCancellationRequested(() => stopped.abort());
      let before = 0;
      return setup({
        project, tools, cli: context.asAbsolutePath("dist/cli.js"), env: chromeEnv(), signal: stopped.signal,
        progress: (done, of) => { progress.report({ message: `${done} of ${of}`, increment: ((done - before) / of) * 100 }); before = done; },
      }).catch((e: Error) => ({ ok: false, text: e.message }));
    });
    if (stopped.signal.aborted) return;
    if (!got.ok) return void vscode.window.showErrorMessage("No component can be shown: " + got.text.split("\n")[0]);
    await vscode.env.clipboard.writeText(got.text);
    vscode.window.showInformationMessage("Setup prompt copied. Paste it into your coding agent.");
  };

  const matters = (d: vscode.TextDocument) => d.uri.scheme === "file" && /\.([cm]?[jt]sx?|css|scss|less)$/.test(d.fileName);
  const edits = () => Object.fromEntries(vscode.workspace.textDocuments.filter((d) => d.isDirty && matters(d)).map((d) => [d.fileName, d.getText()]));
  const panel = createPanel(clientOf, matters, edits, copyPrompt);

  context.subscriptions.push(
    log, { dispose: stop }, panel,
    vscode.commands.registerCommand("schaukasten.open", panel.open),
    vscode.commands.registerCommand("schaukasten.restart", () => {
      stop();
      // From nothing: without the bundled dependencies and the sample data that are kept, too.
      try { for (const f of readdirSync(tools)) if (/^(deps|mock)-/.test(f)) rmSync(join(tools, f), { recursive: true, force: true }); } catch {}
      opened(vscode.window.activeTextEditor);
    }),
    vscode.commands.registerCommand("schaukasten.prompt", copyPrompt),
    vscode.commands.registerCommand("schaukasten.log", () => log.show()),
    vscode.workspace.onDidChangeConfiguration((e) => { if (["chrome", "sampleDataModel"].some((s) => e.affectsConfiguration("schaukasten." + s))) { stop(); opened(vscode.window.activeTextEditor); } }),
    vscode.window.onDidChangeActiveTextEditor(opened),
    vscode.languages.registerHoverProvider(LANGUAGES, {
      async provideHover(document, position) {
        const word = document.getWordRangeAtPosition(position, /[A-Za-z_$][\w$]*/);
        if (!word || !/^[A-Z]/.test(document.getText(word))) return;
        const { line, character: column } = position;
        const got = await clientOf(document.fileName)?.show({ path: document.fileName, line, column, edits: edits() }, SIZE);
        if (!got || got.kind === "none") return;
        const text = new vscode.MarkdownString();
        if (got.kind === "error") {
          text.appendMarkdown("*No preview:* ").appendText(got.message.split("\n")[0]!.slice(0, 200));
          // With a name it is this component that fails, and a setup may give it what it misses.
          if (got.name) {
            text.isTrusted = { enabledCommands: ["schaukasten.prompt"] };
            text.appendMarkdown(`\n\n[Copy a setup prompt for your coding agent](command:schaukasten.prompt?${encodeURIComponent(JSON.stringify([document.fileName]))})`);
          }
        } else text.appendMarkdown(`![${got.name}](data:image/${got.image[0] === 0x52 ? "webp" : "png"};base64,${got.image.toString("base64")}|width=${Math.round(got.width)})`);
        return new vscode.Hover(text, word);
      },
    }),
  );
  opened(vscode.window.activeTextEditor);
};

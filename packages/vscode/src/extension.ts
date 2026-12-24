import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import * as vscode from "vscode";
import { Client, findNode } from "@schaukasten/core/client";

// VS Code cuts a hover's text at 100,000 characters, and the picture is part of it: 4 for every 3 bytes.
const SIZE = { maxWidth: 480, maxHeight: 280, scale: 2, maxBytes: 70_000 };
const LANGUAGES = [{ language: "typescriptreact", scheme: "file" }, { language: "javascriptreact", scheme: "file" }];

/** The package a file belongs to. */
const packageOf = (file: string) => {
  for (let dir = dirname(file); dir !== dirname(dir); dir = dirname(dir)) if (existsSync(join(dir, "package.json"))) return dir;
};

export const activate = (context: vscode.ExtensionContext) => {
  const log = vscode.window.createOutputChannel("Schaukasten", { log: true });
  const clients = new Map<string, Client>();
  const stop = () => { for (const c of clients.values()) c.dispose(); clients.clear(); };
  const clientOf = (file: string) => {
    const project = packageOf(file);
    if (!project) return;
    let client = clients.get(project);
    if (!client) {
      const chrome = vscode.workspace.getConfiguration("schaukasten").get<string>("chrome");
      const mine: Client = (client = new Client({
        project, sidecar: context.asAbsolutePath("dist/sidecar.js"), tools: context.globalStorageUri.fsPath,
        // For when it is VS Code's own executable that runs it.
        env: { ELECTRON_RUN_AS_NODE: "1", ...(chrome && { SCHAUKASTEN_CHROME: chrome }) },
        log: (line) => log.info(line),
        exited: () => { if (clients.get(project) === mine) clients.delete(project); },
      }));
      clients.set(project, client);
      log.info(project, "on", findNode());
    }
    return client;
  };
  const opened = (editor?: vscode.TextEditor) => {
    if (editor && vscode.languages.match(LANGUAGES, editor.document)) clientOf(editor.document.fileName)?.open(editor.document.fileName, SIZE);
  };

  context.subscriptions.push(
    log, { dispose: stop },
    vscode.commands.registerCommand("schaukasten.restart", () => { stop(); opened(vscode.window.activeTextEditor); }),
    vscode.commands.registerCommand("schaukasten.log", () => log.show()),
    vscode.window.onDidChangeActiveTextEditor(opened),
    vscode.languages.registerHoverProvider(LANGUAGES, {
      async provideHover(document, position) {
        const word = document.getWordRangeAtPosition(position, /[A-Za-z_$][\w$]*/);
        if (!word || !/^[A-Z]/.test(document.getText(word))) return;
        const { line, character: column } = position;
        const got = await clientOf(document.fileName)?.show({ path: document.fileName, line, column, ...(document.isDirty && { text: document.getText() }) }, SIZE);
        if (!got || got.kind === "none") return;
        const text = new vscode.MarkdownString();
        if (got.kind === "error") text.appendMarkdown("*No preview:* ").appendText(got.message.split("\n")[0]!.slice(0, 200));
        else text.appendMarkdown(`![${got.name}](data:image/${got.image[0] === 0x52 ? "webp" : "png"};base64,${got.image.toString("base64")}|width=${Math.round(got.width)})`);
        return new vscode.Hover(text, word);
      },
    }),
  );
  opened(vscode.window.activeTextEditor);
};

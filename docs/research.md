# What the design rests on

As of 2026-12-24. "Tested" means tried here, on VS Code 1.151.1 on Linux; the rest is from the linked source.

## The extension

- **ESM.** The desktop extension host loads ES modules since 1.100 with `"type": "module"`; the web worker host did not
  at that time ([1.100 notes](https://code.visualstudio.com/updates/v1_100)). Tested. Many guides still say CommonJS only.
- **Newest VS Code only.** `engines.vscode` is `^1.151.0`. Its extension host is Node 24.22.
- **The sidecar runs on the user's Node**, the first on the PATH, if it is 22.18 or newer; else on VS Code's own
  (`process.execPath` with `ELECTRON_RUN_AS_NODE=1`). VS Code's works for most projects, but crashes (SIGSEGV) when a
  Vite plugin loads `sharp` next to Vite's native parts. Tested with minesweeper's vite-imagetools.
- **Hovers** take Markdown once. Images may be `data:` URIs, with `|width=` for their size (tested), and `<video>` with
  `autoplay`, `loop` and `muted` is on the allowed list (`src/vs/base/browser/markdownRenderer.ts`,
  `domSanitize.ts`; not tried yet). No scripts, no updates while shown: a live preview needs a webview.
- **Webviews** can show the Vite page in an iframe. Remote needs `vscode.env.asExternalUri`, whose result has to be
  used as it is ([remote guide](https://code.visualstudio.com/api/advanced-topics/remote-extensions)). Not tried yet.
- **Trust.** Previews run the project's code, so `untrustedWorkspaces` is unsupported: VS Code turns the extension off there.
- **Packaging.** vsce does not know pnpm: bundle everything, then `vsce package --no-dependencies`.
- **Publishing.** Global Azure DevOps tokens end on 2027-01-27; use `vsce publish --azure-credential` from CI
  ([guide](https://code.visualstudio.com/api/working-with-extensions/publishing-extension)). Pre-releases take odd
  minor versions. Open VSX (Cursor, VSCodium) is a separate publish with `ovsx`.
- **Tests in VS Code.** `@vscode/test-cli` is the official way and runs Mocha only. Here the packaged extension was driven
  over `--remote-debugging-port` with a real mouse move, which also checks the picture.

## Staying light

The package is about 24 KB. Nothing heavy is shipped:

| Needed | Where it comes from |
| --- | --- |
| Vite | The project's, or its workspace's. A project without one gets a message for now. |
| Type checker | The project's TypeScript if it is 7.1 or newer. Else TypeScript 7.1.2 is fetched once from npm (35 MB unpacked, checksum verified) into the extension's storage. VS Code's own is 6.0.3, without the fast API. |
| Browser | Chrome, Chromium, Edge or Brave on the machine. |

TypeScript 7's API for extensions can open a connection to the language server that is already running
(`initializeAPIConnection` in `typescript/vscode`). Worth using later: no second checker in memory.

## Setup by an agent

The prompt of `schaukasten init` was given to fresh Claude Sonnet agents on copies of seven projects (2026-12-24). None of
them changed a file outside `.schaukasten`. What they had to work around in the tool, and what is fixed since: pictures
taken mid-fade, crops as large as a toaster's empty layer, one component's storage or theme reaching the next, blank
pictures counted as rendered, errors hidden on React 18.

VS Code cuts a hover's text at 100,000 characters, picture included, so large pictures are sent as WebP.

## Other systems

Developed on Linux. `path.ts` keeps every path with forward slashes, as Vite does. On 2026-12-24 a whole `check` ran with
the Windows builds of Node, Vite and Chrome under Wine. TypeScript's synchronous API hangs there, so types were stubbed:
types on Windows, and everything on macOS, are untested until the workflow in `.github` has run.

## The monorepo

- pnpm 12: settings live in `pnpm-workspace.yaml`; install scripts run only for packages in `allowBuilds`; new
  versions wait a day by default ([11.0 notes](https://pnpm.io/blog/releases/11.0)). Shared versions are in `catalog`.
- Packages import each other's TypeScript source through an export condition, `schaukasten-source`, set in
  `customConditions`: no build before type-checking ([comparison](https://colinhacks.com/essays/live-types-typescript-monorepo)).
- TypeScript 7 checks, tsdown bundles, Vitest tests. `erasableSyntaxOnly` keeps the sources runnable by Node as they are.

## Others

Preview.js is archived (last push 2026-03-28). Jinno has about 13,900 installs. The hover-specific ones found are
small or HTML-only. This was one search, not a survey.

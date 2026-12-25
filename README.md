# Propsicle

Hover a React component's name in VS Code and see it, rendered by the project's own Vite.
[Install it from the Marketplace](https://marketplace.visualstudio.com/items?itemName=MasterGordon.propsicle).

![A button and its variants in the hover](docs/pictures/hover.png)

"Propsicle: Open Preview to the Side" shows the component at the cursor live, with its variants, light and dark.

![A hotel card live in the side panel](docs/pictures/panel.png)

Sample props come from the component's TypeScript types, so there are no stories to write.
[The extension's README](packages/vscode/README.md) says what it needs, what runs and what is downloaded.

## What is in here

| Package | What it is |
| --- | --- |
| `packages/core` | The previews: serving a project, sampling props from its types, rendering in Chrome. `sidecar` is the process an editor starts, `protocol` how it talks, `client` a small client for Node. No editor in it. |
| `packages/cli` | `propsicle check` renders every component and says what fails, by cause. `propsicle init` prints the same as a prompt for a coding agent. |
| `packages/site` | [propsicle.gordon.business](https://propsicle.gordon.business), with small imitations of VS Code to try it in. `deploy.sh` puts it there. |
| `packages/vscode` | The VS Code extension: starts the sidecar, puts its pictures in the hover, and shows the component at the cursor live in a side panel. |

## Work on it

Node 24 or newer, and Chrome, Chromium, Edge or Brave (`PROPSICLE_CHROME` names another).

    npx pnpm@12 install
    pnpm check       types and tests
    pnpm package     packages/vscode/propsicle.vsix
    code --install-extension packages/vscode/propsicle.vsix

[docs/research.md](docs/research.md) has what the design rests on.

## What a project can add

`.propsicle/` in a package, all of it optional: `wrapper.tsx` (the app's providers; gets `theme`, "light" or "dark" once chosen in the panel), `setup.ts` (globals, mocked
requests), `config.ts` (styles, files, Vite overrides), `fixtures/<path of a component's file>` (examples).

A coding agent can write it: "Propsicle: Copy Setup Prompt" in VS Code checks the project and copies what to paste.

## License

[MIT](LICENSE). `packages/core/assets/refresh.js` is React's, by Meta, and the file icons of the site are seti-ui's, by Jesse Weed: both MIT, with their notices in the files.

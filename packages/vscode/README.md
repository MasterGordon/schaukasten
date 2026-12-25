# Schaukasten

Hover a React component's name and see it.

![A button and its variants, shown while the mouse is over its name](https://raw.githubusercontent.com/MasterGordon/schaukasten/main/docs/pictures/hover.png)

- **On hover:** the component, drawn with your project's own styles and build setup. On its definition you see its variants, on a usage the props given there, as far as the file itself can say what they are. Edits count before you save them.
- **To the side:** "Schaukasten: Open Preview to the Side" shows the component at the cursor live. Click it, type in it, set its props, try it at the width of a phone, switch between light and dark. It keeps its state while you edit.
- **No stories to write:** sample props come from the component's TypeScript types.

![A hotel card live beside its code, with a field for each of its props](https://raw.githubusercontent.com/MasterGordon/schaukasten/main/docs/pictures/panel.png)

## What it needs

- Chrome, Chromium, Edge or Brave on the machine with the project. `schaukasten.chrome` in the settings names another one.
- A React project with its dependencies installed.
- Best with Node.js 22.18 or newer, also from fnm, nvm, Volta, mise or asdf. Without one, VS Code's own runtime is used, which some projects' plugins crash.

It also works in remote windows (SSH, containers). The browser is then needed on the remote side.

## When components need a theme, a store or data

Run "Schaukasten: Copy Setup Prompt" and paste the result into your coding agent. It checks your components, says which do not render and why, and tells the agent how to fix that in a `.schaukasten` folder, without touching your code.

## Widths of your own

The side panel offers the widths of a phone, a tablet and a desktop. `schaukasten.widths` replaces them, for a single project in its `.vscode/settings.json`:

```json
"schaukasten.widths": { "Phone": 390, "Tablet": 820, "Wide": 1536 }
```

## More believable sample data

By default a title is "Title" and tags are "Tag 1", "Tag 2". With `schaukasten.sampleDataModel` turned on, a small language model on your machine writes texts and amounts that fit the component. It is asked once per component and its answers are kept; "Schaukasten: Restart Previews" asks again. A hover that comes before the answer shows the plain samples, the side panel updates by itself.

A comment above a prop steers what is written, with the model or without:

```ts
interface TeaserProps {
  /** Name of a small family hotel in the Alps */
  name: string;
  /** From 1-3 */
  rating: number;
  /** @example Tyrol */
  region: string;
}
```

The words are a hint for the model. A comment goes on its own line above the prop. A range (also `@minimum` and `@maximum`) and `@example` count without it, too.

The model's license does not cover commercial use by companies with 10 million US dollars or more in yearly revenue. There is no build for Macs with an Intel processor.

## What runs and what is downloaded

- **Your project's code runs:** its Vite config and plugins as a normal process, its components in a browser without a window. That is why the extension is off in folders you have not trusted.
- **Previews have no network:** in the hover and in the side panel, a component can reach nothing but the project's preview server, not even other servers on your machine.
- **Downloaded once, only if your project lacks them:** TypeScript 7 and Vite, from registry.npmjs.org, checked against fixed checksums.
- **Only if you turn on `schaukasten.sampleDataModel`:** a small language model (LFM2.5-350M) and llama.cpp, which runs it, about 245 MB from huggingface.co and github.com, also checked against fixed checksums. It runs on your machine.
- **Nothing is sent anywhere.** There is no telemetry.

What Vite bundled of your dependencies is kept in the extension's own folder, so that the next start is faster. "Schaukasten: Restart Previews" deletes it.

The process behind it stops after 10 minutes without use.

## Known limits

- React only.
- The first hover in a very large project can take several seconds.
- macOS has not been tested yet.

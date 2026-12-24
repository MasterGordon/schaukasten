# Schaukasten

Hover a React component's name and see it.

- **On hover:** the component, drawn with your project's own styles and build setup. On its definition you see its variants, on a usage the props given there, as far as the file itself can say what they are. Edits count before you save them.
- **To the side:** "Schaukasten: Open Preview to the Side" shows the component at the cursor live. Click it, type in it, set its props, try it at the width of a phone, switch between light and dark. It keeps its state while you edit.
- **No stories to write:** sample props come from the component's TypeScript types.

## What it needs

- Chrome, Chromium, Edge or Brave on the machine with the project. `schaukasten.chrome` in the settings names another one.
- A React project with its dependencies installed.

It also works in remote windows (SSH, containers). The browser is then needed on the remote side.

## When components need a theme, a store or data

Run "Schaukasten: Copy Setup Prompt" and paste the result into your coding agent. It checks your components, says which do not render and why, and tells the agent how to fix that in a `.schaukasten` folder, without touching your code.

## What runs and what is downloaded

- **Your project's code runs:** its Vite config and plugins as a normal process, its components in a browser without a window. That is why the extension is off in folders you have not trusted.
- **Previews have no network:** in the hover and in the side panel, a component can reach nothing but the project's preview server, not even other servers on your machine.
- **Downloaded once, only if your project lacks them:** TypeScript 7 and Vite, from registry.npmjs.org, checked against fixed checksums.
- **Nothing is sent anywhere.** There is no telemetry.

What Vite bundled of your dependencies is kept in the extension's own folder, so that the next start is faster. "Schaukasten: Restart Previews" deletes it.

The process behind it stops after 10 minutes without use.

## Known limits

- React only.
- The first hover in a very large project can take several seconds.
- macOS has not been tested yet.

# Changelog

## 0.1.1

The extension is now called Propsicle. Under its first name, Schaukasten, there was only 0.1.0.

- Finds the Node.js of fnm, nvm, Volta, mise, asdf and nodenv, also when VS Code was not started from a terminal. Without it, "Copy Setup Prompt" could end with "the check ended (null)".
- Says so when a check or a preview crashes.
- Pictures in the README.

## 0.1.0

First release: previews on hover, a live preview to the side, and a setup prompt for coding agents.

- Sample props with lists whose items differ and with an object's optional fields; a usage's own variables where the file says what they are.
- Optional: sample texts and amounts written by a small language model on your machine (`propsicle.sampleDataModel`).
- A comment above a prop counts: ranges ("From 1-3", `@minimum`, `@maximum`), `@example`, and words as a hint for the model.
- In the side panel: text and number props, the width of a phone, tablet or desktop (or your own: `propsicle.widths`), and state that survives an edit.

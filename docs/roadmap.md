# Roadmap to 1.0

The goal: published on the VS Code Marketplace and Open VSX. Each step ends with its check passing in a real VS Code.

## 1. The hover is finished

- [x] Test what is built but unproven: usages with their own props, unsaved edits, the restart command
- [x] Turn those, and the hovers tested by hand so far, into an automated test of the packaged extension
- [x] Next.js and webpack projects without Vite: fetch Vite once, like TypeScript
- [x] Sample props on TypeScript 7.0
- [x] Twenty: a clear message, or the source, when a workspace package its config needs is not built

Done when: in minesweeper and each of the nine cloned repos, a hover shows a preview or says what to do. All do but components that miss a provider: those name the error only, until step 2 offers the setup.

## 2. Setup from VS Code

- [ ] Ship the CLI in the extension, so that the prompt works without npm
- [ ] Command "Copy Setup Prompt": runs the check with progress, then copies the prompt
- [ ] A hover that fails for want of a provider offers that command
- [ ] Reload previews when `.schaukasten/` changes

Done when: a fresh agent sets up a project from the copied prompt, with nothing else installed.

## 3. Side panel

- [ ] "Open Preview": the component live in a panel, with clicks, typing and animation
- [ ] Follows the cursor and updates while typing
- [ ] Pick a variant; switch between light and dark

Done when: BounceImg bounces on a click and a dialog can be opened and closed.

## 4. Ready for others

- [ ] Windows, with the real type checker, in a virtual machine
- [ ] macOS: needs a Mac, or the CI workflow on GitHub
- [ ] Remote (SSH, WSL, containers): hover and panel
- [ ] Clear messages for: no Chrome, dependencies not installed, no network for the first download
- [ ] Memory and idle use measured; the process stops when it is not needed

## 5. Publish

- [ ] License, publisher name, icon, marketplace README with recordings, changelog
- [ ] Say plainly what runs and what is downloaded: the project's code, TypeScript, Vite
- [ ] Pre-release (0.1), then fix what comes back
- [ ] 1.0 on the Marketplace and Open VSX

## After 1.0

- Sprinter on the same core
- Moving pictures in the hover (looping video is allowed there, untested)
- Sharing VS Code's own TypeScript 7 server instead of a second checker
- Vue, Svelte and others

# Roadmap to 1.0

The goal: published on the VS Code Marketplace and Open VSX. Each step ends with its check passing in a real VS Code.

## 1. The hover is finished

- [x] Test what is built but unproven: usages with their own props, unsaved edits, the restart command
- [x] Turn those, and the hovers tested by hand so far, into an automated test of the packaged extension
- [x] Next.js and webpack projects without Vite: fetch Vite once, like TypeScript
- [x] Sample props on TypeScript 7.0
- [x] Twenty: a clear message, or the source, when a workspace package its config needs is not built

Done when: in minesweeper and each of the nine cloned repos, a hover shows a preview or says what to do. All do but components that miss a provider: those name the error only and offer the setup of step 2.

## 2. Setup from VS Code

- [x] Ship the CLI in the extension, so that the prompt works without npm
- [x] Command "Copy Setup Prompt": runs the check with progress, then copies the prompt
- [x] A hover that fails for want of a provider offers that command
- [x] Reload previews when `.schaukasten/` changes

Done when: a fresh agent sets up a project from the copied prompt, with nothing else installed.

## 3. Side panel

- [x] "Open Preview": the component live in a panel, with clicks, typing and animation
- [x] Follows the cursor and updates while typing
- [x] Pick a variant; write text and numbers; switch between light and dark, phone, tablet and desktop
- [x] Optional: sample texts from a small language model on the machine (LFM2.5-230M; tried on Linux only)
- [x] State survives an edit (React Fast Refresh, for the panel alone)

Done when: BounceImg bounces on a click and a dialog can be opened and closed.

## 4. Ready for others

- [x] Windows, with the real type checker: all tests on a Windows 11 PC with Edge and with Brave
- [ ] macOS: a friend of Gordon's tests it later; not needed for the pre-release
- [x] Remote: hover and panel over SSH in a container, as root too (WSL and Dev Containers work the same way, not tried)
- [x] Clear messages for: no Chrome, dependencies not installed, no network for the first download
- [x] Memory and idle use measured (about 940 MB for minesweeper, hardly any CPU); the process stops after 10 minutes without use

## 5. Publish

- [x] License (MIT), icon, marketplace README, changelog
- [ ] Publisher name and repository address in `packages/vscode/package.json`; pictures in the README, which need that address
- [x] Say plainly what runs and what is downloaded: the project's code, TypeScript, Vite
- [ ] Pre-release (0.1), published by Gordon by hand, then fix what comes back
- [ ] 1.0 on the Marketplace and Open VSX

## After 1.0

- Sprinter on the same core
- Moving pictures in the hover (looping video is allowed there, untested)
- Sharing VS Code's own TypeScript 7 server instead of a second checker
- Vue, Svelte and others

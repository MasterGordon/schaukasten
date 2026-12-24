// What the user pastes into their coding agent: how the folder works, and what this project's check found.
export const setupPrompt = (report: string, { dir, command = "npx schaukasten", sample = 0, begun = false }: { dir: string; command?: string; sample?: number; begun?: boolean }) => `Set up component previews for the React project in ${dir}

That folder is where every path below starts, and where to run the commands.

A preview tool renders single components of this project, outside the app, to show them in the editor on hover. It gives
each component sample props made from its TypeScript types. Many components need more than that: a theme, a store, a
router, data. Your job is to provide it, in a folder named .schaukasten, so that as many components as possible render and
look like they do in the app.

Check your work with:

    ${command} check${sample ? " --sample " + sample : ""}                 render the components, list what fails by cause
    ${command} check --only 'Button|Card'   only the files or components that match (a regular expression)

Files you can write, all optional:

- .schaukasten/wrapper.tsx: default-exports a component that takes children and puts every preview inside the app's
  providers (theme, store, router, query client, i18n). Start from the app's entry file: use the same providers in the
  same order, without what needs a server, a login or a full page. Prefer in-memory versions (MemoryRouter).
  It gets a prop theme: "light", "dark", or undefined for the project's default. Pass it to the theme provider, if any.
- .schaukasten/setup.ts: runs once before anything else. For globals the app expects (window.env, i18n) and for replacing
  fetch with sample answers.
- .schaukasten/config.ts: default-exports an object, all fields optional:
    css: string[]          global stylesheets, instead of the ones listed below (paths from here, or package names)
    include, exclude: string[]   globs of component files
    vite: object           merged over the project's Vite config: resolve.alias, define, plugins, css
    dropPlugins: string[]  names of Vite plugins to leave out
- .schaukasten/fixtures/<path of the component's file>: for a component that sample props cannot serve, such as a menu item
  that needs its menu, or one that needs realistic data. .schaukasten/fixtures/src/Tabs.tsx exports, for each component of
  src/Tabs.tsx it covers, a component with the same export name and no props that renders a good example.

Rules:

- Write only inside .schaukasten. Do not change the app's code, its config or its dependencies, even when that would be easier.
- Never contact a real server, and do not copy secrets from .env files. The preview page has no network: mock data instead.
- Work from the most common cause to the rarest: one provider often fixes dozens of components. Write fixtures last,
  and only for components worth showing. It is fine to leave whole pages, routes and components that draw nothing by
  design; do not write a fixture that shows something other than the component just to make the count go up.
- Pictures are taken once nothing moves, with fades and slides at their end. Do not turn animations off: the editor also
  shows components live, where they should play.
- A component that renders is not yet right. Look at the contact sheets (.schaukasten/out/sheet-1.png, …) for missing styles,
  fonts, theme or text, and fix those too.
- Stop when what is left is not worth its effort. Finish with a short summary: how many render, what you added, and
  what you left and why.

${begun ? "The check as it is now, with what .schaukasten already has. Read that first and build on it:" : "The first check, before any setup:"}

${report}`;

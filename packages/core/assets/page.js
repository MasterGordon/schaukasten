// The page: renders one component with sampled props and says what came of it. No JSX: nothing transforms it.
import { createElement as h, Component, Fragment, Suspense } from "react";
import { createRoot } from "react-dom/client";
import { flushSync } from "react-dom";

const stage = document.getElementById("stage");
const problems = [];
let Wrap = Fragment, root, failure, player;
// In an editor's panel: live, and told what to show by the panel around it.
const panel = window.parent !== window ? window.parent : undefined;
let shown = false; // what fails from then on, on a click say, is told at once

class Boundary extends Component {
  state = {};
  static getDerivedStateFromError(error) { return { error }; }
  // React 18 has no onCaughtError: told here, for every version.
  componentDidCatch(error, info) { failed(error, info); }
  render() { return this.state.error ? null : this.props.children; }
}

const told = (e) => String(e?.message ?? e);
const names = (stack) => [...(stack ?? "").matchAll(/^\s+at ([\w$.]+)/gm)].map((m) => m[1]).filter((n) => /^[A-Z]/.test(n) && !/^(Boundary|Suspense)$/.test(n)).slice(0, 4);
const failed = (e, info) => { failure ??= { message: told(e), within: names(info?.componentStack) }; if (panel && shown) panel.postMessage({ status: "broke", message: told(e) }, "*"); };

// The how-manieth of a list a value is for, from 1: "tags" are "Tag 1", "Tag 2".
const numbered = (name, i) => title(i ? name.replace(/ies$/, "y").replace(/([^s])s$/, "$1") : name) + (i ? " " + i : "");
const title = (name) => name.replace(/([a-z])([A-Z])/g, "$1 $2").replace(/^./, (c) => c.toUpperCase());
const HOUR = 3600e3;
const PICTURE = "data:image/svg+xml," + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96"><rect width="96" height="96" fill="#7aa2f7"/><circle cx="48" cy="38" r="18" fill="#fff"/><path d="M12 96a36 36 0 0 1 72 0" fill="#fff"/></svg>');

// A value for a prop, from what the checker said its type is and what its name suggests.
const sample = (recipe, i = 0) => {
  switch (recipe.k) {
    case "lit": return recipe.v;
    case "str":
      if (/^(src|image|img|avatar|picture|logo|photo)$|(Src|Image|Img|Avatar)$|(image|avatar|logo|picture).?url$/i.test(recipe.name)) return PICTURE;
      if (/href|link|url|to$|path/i.test(recipe.name)) return "/";
      if (/color/i.test(recipe.name)) return "#7aa2f7";
      if (/(At|Date|date|time)$/.test(recipe.name)) return new Date(Date.now() - HOUR * (i || 1)).toISOString();
      if (/email/i.test(recipe.name)) return ["ada", "grace", "alan"][i && i - 1] + "@example.com";
      if (/id$/i.test(recipe.name)) return "a1b2c" + (3 + (i && i - 1));
      return numbered(recipe.name, i);
    case "num":
      if (recipe.min !== undefined || recipe.max !== undefined) {
        const { min = Math.min(0, recipe.max), max = min + 100 } = recipe, step = Number.isInteger(min) && Number.isInteger(max) ? 1 : (max - min) / 10;
        return Math.max(min, Number((max - step * (i || 1)).toFixed(3)));
      }
      if (i && /(^i|I)d$|^key$/.test(recipe.name)) return i;
      if (/started|created|start/i.test(recipe.name)) return Date.now() - (1 + (i || 1)) * HOUR;
      if (/finished|updated|ended|time|date|At$/.test(recipe.name)) return Date.now() - (i || 1) * HOUR;
      if (/width|height/i.test(recipe.name)) return 200;
      if (/size/i.test(recipe.name)) return 24;
      return /stage|level|index|count/i.test(recipe.name) ? 3 : 42 - 7 * (i && i - 1);
    case "bool": return false;
    case "fn": return () => {};
    case "node": return "Content";
    case "date": return new Date(Date.now() - i * 24 * HOUR);
    case "one": return recipe.of[(i && i - 1) % recipe.of.length];
    case "arr": return recipe.of ? [1, 2, 3].map((n) => sample(recipe.of, n)) : [];
    case "obj": return Object.fromEntries(Object.entries(recipe.props).map(([k, r]) => [k, sample(r, i)]));
  }
};

// What a model made up takes the place of the samples it is for.
const over = (made, of) => of === undefined || made === undefined ? made
  : Array.isArray(made) && Array.isArray(of) ? made.map((m, i) => over(m, of[i]))
  : typeof made === "object" && made && typeof of === "object" && of ? { ...made, ...Object.fromEntries(Object.keys(of).map((k) => [k, over(made[k], of[k])])) }
  : typeof made === typeof of ? of : made;
const sampled = (component, mock) => {
  const props = {};
  for (const p of component?.props ?? []) if (!p.optional) props[p.name] = p.choices ? p.choices[0] : sample(p.recipe);
  return over(props, mock);
};
const elements = (Comp, { component, mock, label, usage, picked = {} }, real) => {
  const props = { ...sampled(component, mock), ...real };
  const make = (extra, text, key) =>
    component?.children ? h(Comp, { ...props, ...extra, ...picked, key }, text) : h(Comp, { ...props, ...extra, ...picked, key });
  if (usage) return make(usage.props, usage.children ?? title(label));
  // Every choice of the first prop that has a few: a button's variants side by side.
  const by = component?.props.find((p) => p.choices?.length > 1 && p.choices.length <= 8);
  if (!by || by.name in picked) return make({}, title(label));
  return h("div", { style: { display: "flex", flexWrap: "wrap", gap: 12, alignItems: "center" } },
    by.choices.map((choice) => make({ [by.name]: choice }, title(String(choice)), String(choice))));
};

// "rgb(0, 255, 0)" ends in a 0 too, and is green.
const clear = (color) => !color || color === "transparent" || /^rgba\(.*, 0\)$|\/ 0\)$/.test(color);
const paints = (e, s) =>
  /^(IMG|CANVAS|VIDEO|INPUT|TEXTAREA|SELECT|IFRAME|path|circle|rect|line|polyline|polygon|use|image|text|ellipse)$/.test(e.tagName) ||
  [...e.childNodes].some((n) => n.nodeType === 3 && n.data.trim()) ||
  !clear(s.backgroundColor) || s.backgroundImage !== "none" || s.boxShadow !== "none" ||
  ["Top", "Right", "Bottom", "Left"].some((side) => parseFloat(s["border" + side + "Width"]) > 0 && !clear(s["border" + side + "Color"]));
// The box of what shows, without what covers the whole page (a dialog's backdrop). What paints nothing, like a toaster's
// empty layer, counts only when nothing else is there; painted: any of it can be seen.
const box = () => {
  const seen = { l: Infinity, t: Infinity, r: -Infinity, b: -Infinity, painted: true }, laid = { ...seen, painted: false };
  for (const e of document.body.querySelectorAll("*")) {
    if (e === stage || /^(SCRIPT|STYLE)$/.test(e.tagName)) continue;
    const q = e.getBoundingClientRect();
    if (q.width < 1 || q.height < 1 || (q.width >= innerWidth && q.height >= innerHeight) || (q.width <= 1 && q.height <= 1)) continue;
    const s = getComputedStyle(e);
    if (s.visibility === "hidden" || (s.position === "absolute" && s.clip !== "auto")) continue;
    const to = paints(e, s) ? seen : laid;
    to.l = Math.min(to.l, q.left); to.t = Math.min(to.t, q.top); to.r = Math.max(to.r, q.right); to.b = Math.max(to.b, q.bottom);
  }
  return [seen, laid].find((o) => o.r > o.l);
};
// The app's background is often its layout's, not the page's: without one, the one that what shows can be read on.
const LIGHT = "#fff", DARK = "#18181b";
const pixel = new OffscreenCanvas(1, 1).getContext("2d", { willReadFrequently: true });
const rgba = (color) => {
  pixel.clearRect(0, 0, 1, 1);
  pixel.fillStyle = color;
  pixel.fillRect(0, 0, 1, 1);
  return pixel.getImageData(0, 0, 1, 1).data;
};
const LEANING = "schaukasten-dark";
const readable = (theme) => {
  const { body, documentElement: html } = document;
  body.style.background = body.style.color = "";
  if (rgba(getComputedStyle(body).backgroundColor)[3] || rgba(getComputedStyle(html).backgroundColor)[3]) return;
  const plain = getComputedStyle(body).color;
  let light = 0, dark = 0;
  const walker = document.createTreeWalker(body, NodeFilter.SHOW_TEXT);
  while (walker.nextNode()) {
    const at = walker.currentNode.parentElement, length = walker.currentNode.data.trim().length;
    // Text no one gave a color says nothing.
    if (!length || at.closest("script,style") || getComputedStyle(at).color === plain) continue;
    let e = at;
    for (; e !== body; e = e.parentElement) { const s = getComputedStyle(e); if (s.backgroundImage !== "none" || rgba(s.backgroundColor)[3] > 127) break; }
    if (e !== body) continue;
    const [r, g, b, a] = rgba(getComputedStyle(at).color);
    if (a) 0.2126 * r + 0.7152 * g + 0.0722 * b > 150 * (a / 255) ? (light += length) : (dark += length);
  }
  // Nothing to go by here: like most of the project's other components, or its theme.
  const others = Number(localStorage.getItem(LEANING) ?? 0);
  if (light !== dark) localStorage.setItem(LEANING, String(others + Math.sign(light - dark)));
  const isDark = theme ? theme === "dark" : (light - dark || others || (html.matches(".dark,[data-theme=dark]") || body.matches(".dark") ? 1 : -1)) > 0;
  body.style.background = isDark ? DARK : LIGHT;
  if (isDark && plain === "rgb(0, 0, 0)") body.style.color = "#ffffffe6";
};
// What fades or slides in is shown where it ends; what repeats forever has no end.
const settle = () => { for (const a of document.getAnimations()) if (a.effect?.getComputedTiming().endTime !== Infinity) try { a.finish(); } catch {} };
// What one component leaves behind (a theme, a sign-out) is not there for the next.
const both = [localStorage, sessionStorage], roots = [document.documentElement, document.body];
const state = () => [both.map((s) => Object.entries(s).filter(([k]) => k !== LEANING)), roots.map((e) => [...e.attributes].map((a) => [a.name, a.value]))];
let first;
const restore = () => {
  first ??= state();
  first[0].forEach((entries, i) => {
    const s = both[i], had = new Map(entries);
    for (const k of Object.keys(s)) if (k !== LEANING && !had.has(k)) s.removeItem(k);
    for (const [k, v] of had) if (s.getItem(k) !== v) s.setItem(k, v);
  });
  first[1].forEach((attributes, i) => {
    const e = roots[i], had = new Map(attributes);
    for (const { name } of [...e.attributes]) if (!had.has(name)) e.removeAttribute(name);
    for (const [k, v] of had) if (e.getAttribute(k) !== v) e.setAttribute(k, v);
  });
};
// The ways projects say light or dark; prefers-color-scheme comes from the panel, and the wrapper gets it as a prop.
const themed = (theme) => {
  if (!theme) return;
  const [html, body] = roots, other = theme === "dark" ? "light" : "dark";
  for (const e of roots) if (e.classList.contains(other)) e.classList.replace(other, theme);
  html.classList.add(theme);
  html.style.colorScheme = theme;
  html.dataset.theme = theme;
  for (const e of [html, body]) for (const { name, value } of [...e.attributes]) if (name.startsWith("data-") && value === other) e.setAttribute(name, theme);
};
const frame = () => new Promise((done) => requestAnimationFrame(() => done()));
const wait = (ms) => new Promise((done) => setTimeout(done, ms));

window.__hide = () => { clearInterval(player); root?.unmount(); root = undefined; };
// The panel's controls: for what is picked from a few, switched, or written.
const controls = ({ component, mock, usage }, real) => {
  const now = { ...sampled(component, mock), ...real, ...usage?.props };
  return (component?.props ?? []).filter((p) => /^(boolean|string|number)$/.test(p.type) || (p.choices?.length > 1 && p.choices.length <= 20)).slice(0, 12).map(({ name, type, choices, min, max }) => {
    const is = now[name];
    return { name, type, choices, min, max, is: /^(string|number)$/.test(typeof is) && !String(is).startsWith("data:") ? String(is) : "" };
  });
};
let held; // what the panel shows, to keep its state when only the code changed
window.__show = async (ask) => {
  const clean = () => { window.__hide(); restore(); themed(ask.theme); failure = undefined; shown = false; };
  // In a panel the last one stays until the next is loaded, or for good when that does not load.
  if (!panel) clean();
  // Styles that changed with a source: a new Tailwind class.
  for (const url of ask.styles ?? []) await import(/* @vite-ignore */ url);
  const { M, F } = await import(/* @vite-ignore */ ask.url);
  // What a usage's other props are, as far as the file it is in can say: an app's page may take too long to load for that.
  const usage = ask.values && await Promise.race([import(/* @vite-ignore */ ask.values).then((m) => m.__usage, () => {}), wait(1500)]);
  const real = {};
  for (const [name, value] of Object.entries(usage ?? {})) try { const is = value(); if (is !== undefined) real[name] = is; } catch {}
  const same = JSON.stringify([ask.file, ask.name, ask.theme, ask.picked, ask.usage]), keep = panel && root && shown && !failure && held === same;
  held = same;
  if (keep) shown = false;
  else if (panel) {
    // What the frame around it says arrives a moment later.
    const to = matchMedia("(prefers-color-scheme: " + (ask.theme ?? "light") + ")");
    for (let i = 0; !to.matches && i < 20; i++) await wait(15);
    clean();
  }
  const Comp = M[ask.name], made = ask.usage ? undefined : F?.[ask.name];
  if (!made && (!Comp || !/^(function|object)$/.test(typeof Comp) || (typeof Comp === "object" && !Comp.$$typeof))) return { status: "skip" };
  if (Comp?.$$typeof === Symbol.for("react.context") && !made) return { status: "skip" };
  const draw = () => { try { flushSync(() => root.render(h(Boundary, null, h(Wrap, Wrap === Fragment ? null : { theme: ask.theme }, h(Suspense, { fallback: h("i", { "data-waiting": "" }) }, made ? h(made) : elements(Comp, ask, real)))))); } catch (e) { failed(e); } };
  const anew = () => { stage.style.width = ""; root = createRoot(stage, { onUncaughtError: failed, onCaughtError: failed, onRecoverableError() {} }); draw(); };
  if (keep) {
    try { window.__refresh(); } catch (e) { failed(e); }
    if (!failure) draw();
    // State that no longer fits, like after another hook: from the start.
    if (failure) { clean(); anew(); }
  } else anew();
  const error = () => failure && { status: "error", ...failure };
  // Real props can fail where samples do not: they may need what only the app has.
  if (failure && ask.values) return window.__show({ ...ask, values: undefined });
  if (failure) return error();
  const images = [...document.images].filter((i) => !i.complete);
  if (images.length) await Promise.race([Promise.all(images.map((i) => i.decode().catch(() => {}))), wait(400)]);
  let at = box();
  // Nothing yet: what is loaded lazily, or shown by an effect.
  for (const end = performance.now() + (stage.querySelector("[data-waiting]") ? 4000 : 500); !failure && !at?.painted && performance.now() < end; at = box()) await wait(30);
  if (!at || at.r - at.l < 24 || /(^|\s)w-full(\s|$)/.test(stage.firstElementChild?.className ?? "")) { stage.style.width = "560px"; await frame(); at = box(); }
  if (!panel) for (let i = 0, same = 0; same < 3 && i < 30; i++) {
    settle();
    await frame();
    const next = box();
    same = next?.l === at?.l && next?.t === at?.t && next?.r === at?.r && next?.b === at?.b ? same + 1 : 0;
    at = next;
  }
  if (failure) return error();
  if (stage.querySelector("[data-waiting]")) return { status: "error", message: "it never stops loading (a Suspense that does not resolve)", within: [] };
  if (!at) return { status: "empty", html: stage.innerHTML.slice(0, 200) };
  if (!at.painted) return { status: "empty", html: stage.innerHTML.slice(0, 200) };
  readable(ask.theme);
  if (panel) return { status: "ok", wide: document.documentElement.scrollWidth > innerWidth ? document.documentElement.scrollWidth : undefined, controls: made ? [] : controls(ask, real) };
  // One that animates on a press is pressed.
  if (ask.play) {
    const press = () => (stage.querySelector("img,button,[role=button],[onclick]") ?? stage.firstElementChild)?.click();
    setTimeout(press, 250);
    player = setInterval(press, 1300);
  }
  const grow = ask.play ? 0.11 : 0;
  const px = 12 + (at.r - at.l) * grow, py = 12 + (at.b - at.t) * grow;
  const x = Math.max(0, at.l - px), y = Math.max(0, at.t - py);
  return { status: "ok", x, y, width: Math.min(at.r + px, innerWidth) - x, height: Math.min(at.b + py, innerHeight) - y };
};
addEventListener("click", (e) => { if (e.target.closest?.("a")) e.preventDefault(); });

// Links like "./assets/logo.svg", and the app's router, start from the root.
history.replaceState(null, "", "/");

// What the project loads globally, then the folder's setup and wrapper; one that fails leaves the others.
for (const [what, url] of window.__globals) {
  try {
    const module = await import(/* @vite-ignore */ url);
    if (what === "wrapper") Wrap = module.default;
  } catch (e) { problems.push([what, told(e), url]); }
}
window.__schaukastenReady?.(JSON.stringify(problems));

if (panel) {
  let next, busy = false;
  addEventListener("message", async (e) => {
    if (e.source !== panel) return;
    next = e.data;
    if (busy) return;
    for (busy = true; next; ) {
      const ask = next;
      next = undefined;
      // One that does not load: the sidecar knows why.
      const got = await window.__show(ask).catch((e) => ({ status: "unloaded", message: told(e) }));
      shown = got.status === "ok";
      if (!next) panel.postMessage(got, "*");
    }
    busy = false;
  });
  // The editor's shortcuts, which a frame in a frame would swallow; not those for the text in a field.
  addEventListener("keydown", (e) => {
    if (e.defaultPrevented || !(e.ctrlKey || e.metaKey || /^F\d/.test(e.key)) || (!e.shiftKey && /^[acvxyz]$/i.test(e.key))) return;
    const { key, code, keyCode, ctrlKey, metaKey, shiftKey, altKey } = e;
    e.preventDefault();
    panel.postMessage({ status: "key", key: { key, code, keyCode, ctrlKey, metaKey, shiftKey, altKey } }, "*");
  });
  panel.postMessage({ status: "ready", problems: problems.map(([what, message]) => what + ": " + message) }, "*");
}

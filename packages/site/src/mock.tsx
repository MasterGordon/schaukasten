// A small VS Code: files, a hover with a picture, a preview to the side, and a coding agent's answer to the setup prompt.
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "preact/hooks";
import type { Example, Try } from "./examples.ts";
import { tokens } from "./highlight.ts";
import { FileIcon, Icon } from "./icons.tsx";
import { find, near, propsOf, type Found } from "./read.ts";
import { draw, ready, WRAPPER, type Ask, type Files } from "./run.ts";

const calm = matchMedia("(prefers-reduced-motion: reduce)"), night = matchMedia("(prefers-color-scheme: dark)");
const LINE = 21;

const Picture = ({ files, ask, theme = "", failed }: { files: Files; ask: Ask; theme?: string; failed: (message?: string) => void }) => {
  const host = useRef<HTMLDivElement>(null);
  const [on, set] = useState(false);
  useEffect(() => void ready().then(() => set(true)), []);
  useLayoutEffect(() => {
    if (on) draw(host.current!.shadowRoot ?? host.current!.attachShadow({ mode: "open" }), files, ask, theme, failed);
  }, [on, files, theme, JSON.stringify(ask)]);
  return <div class="picture" ref={host} />;
};

type Tip = { found: Found; x: number; y: number };
const Hover = ({ tip, files, open, keep, leave }: { tip: Tip; files: Files; open: string; keep: () => void; leave: () => void }) => {
  const [why, failed] = useState<string>();
  const { found } = tip, box = useRef<HTMLDivElement>(null);
  const [at, place] = useState({ left: 0, top: 0 });
  useLayoutEffect(() => {
    const fit = () => {
      const { offsetWidth: w, offsetHeight: h, offsetParent } = box.current!, room = offsetParent as HTMLElement;
      // Above the word like in VS Code, or below when there is no room.
      place({ left: Math.max(6, Math.min(tip.x, room.offsetWidth - w - 6)), top: tip.y - h - 2 >= -90 ? tip.y - h - 2 : tip.y + LINE + 2 });
    };
    const seen = new ResizeObserver(fit);
    seen.observe(box.current!);
    return () => seen.disconnect();
  }, [tip]);
  const props = propsOf(files[found.file]!, found.name);
  return (
    <div class="hover" ref={box} style={{ left: at.left + "px", top: at.top + "px" }} role="tooltip" onMouseEnter={keep} onMouseLeave={leave}>
      <div class={why ? "gone" : ""}><Picture files={files} ask={{ ...found, from: open }} failed={failed} /></div>
      {why && <p><i>No preview:</i> {why}</p>}
      <code><Colored text={`const ${found.name}: (${props.length ? "{ " + props.map((p) => p.name).join(", ") + " }" : ""}) => Element`} file="x.tsx" /></code>
    </div>
  );
};

const Colored = ({ text, file }: { text: string; file: string }) => <>{tokens(text, file).map(([kind, part]) => (kind ? <span class={"t-" + kind}>{part}</span> : part))}</>;

const Side = ({ files, of }: { files: Files; of?: { file: string; name: string } }) => {
  const [why, failed] = useState<string>(), [chosen, setTheme] = useState<string>(), [dark, setDark] = useState(night.matches), [picked, pick] = useState<Record<string, unknown>>({});
  // Like the system, until someone picks.
  useEffect(() => { const change = () => setDark(night.matches); night.addEventListener("change", change); return () => night.removeEventListener("change", change); }, []);
  const theme = chosen ?? (dark ? "dark" : "");
  if (!of) return <div class="side"><header>Move the cursor to a component</header></div>;
  const props = propsOf(files[of.file]!, of.name).filter((p) => p.kind === "choice" || p.kind === "boolean");
  const set = (name: string, value: unknown) => { const { [name]: _, ...rest } = picked; pick(value === undefined ? rest : { ...rest, [name]: value }); };
  return (
    <div class="side">
      <header>
        <b>{of.name}</b>
        {props.map((p) => (
          <label key={p.name}>{p.name}{" "}
            {p.choices
              ? <select value={String(picked[p.name] ?? "")} onChange={(e) => set(p.name, e.currentTarget.value || undefined)}><option value="">–</option>{p.choices.map((c) => <option key={c}>{c}</option>)}</select>
              : <input type="checkbox" checked={picked[p.name] === true} onChange={(e) => set(p.name, e.currentTarget.checked || undefined)} />}
          </label>
        ))}
        <label>Theme <select value={theme} onChange={(e) => setTheme(e.currentTarget.value)}><option value="">Light</option><option value="dark">Dark</option></select></label>
      </header>
      {why && <p class="why">{why}</p>}
      <Picture files={files} ask={{ ...of, picked }} theme={theme} failed={failed} />
    </div>
  );
};

const PROMPT = ["> Set up component previews for the React project in ~/shop …", "Read the check: 0 of 1 components render. Price needs a Shop around it.", "Wrote .schaukasten/wrapper.tsx", "Checked again: 1 of 1 components render."];

export const Mock = ({ files: first, open: opened, tries, side, auto, setup }: Example) => {
  const [files, setFiles] = useState(first), [open, setOpen] = useState(opened), [caret, setCaret] = useState(0);
  const [tip, setTip] = useState<Tip>(), [said, say] = useState(0), [pointer, setPointer] = useState<{ x: number; y: number }>();
  const root = useRef<HTMLDivElement>(null), body = useRef<HTMLDivElement>(null), area = useRef<HTMLTextAreaElement>(null), ruler = useRef<HTMLSpanElement>(null);
  const timer = useRef(0), touched = useRef(false);
  const source = files[open]!, changed = JSON.stringify(files) !== JSON.stringify(said === PROMPT.length ? { ...first, ...setup } : first);

  /** Where an offset is, in the body: the hover is not clipped by the code that scrolls. */
  const spot = (offset: number) => {
    const before = source.slice(0, offset).split("\n"), box = body.current!.getBoundingClientRect(), text = area.current!.getBoundingClientRect();
    return { x: text.left - box.left + before.at(-1)!.length * (ruler.current!.getBoundingClientRect().width / 10), y: text.top - box.top + (before.length - 1) * LINE };
  };
  const offsetAt = (e: MouseEvent) => {
    const text = area.current!.getBoundingClientRect(), row = Math.floor((e.clientY - text.top) / LINE), column = Math.floor((e.clientX - text.left) / (ruler.current!.getBoundingClientRect().width / 10));
    const lines = source.split("\n");
    return column >= 0 && column < (lines[row]?.length ?? 0) ? lines.slice(0, row).reduce((n, l) => n + l.length + 1, 0) + column : undefined;
  };
  const later = (ms: number, what: () => void) => { clearTimeout(timer.current); timer.current = window.setTimeout(what, ms); };
  const keep = () => clearTimeout(timer.current), leave = () => later(250, () => setTip(undefined));
  const show = (found: Found) => setTip({ found, ...spot(found.from) });
  const move = (e: MouseEvent) => {
    if (side) return;
    const offset = offsetAt(e), found = offset === undefined ? undefined : find(files, open, offset);
    if (!found) return tip ? leave() : keep();
    if (tip?.found.from === found.from) return keep();
    later(tip ? 60 : 220, () => show(found));
  };
  const go = (file: string) => { setTip(undefined); setCaret(0); setOpen(file); };
  const [wanted, want] = useState<Try>();
  // After the file is open: where its text is, is known then.
  useLayoutEffect(() => {
    if (!wanted || wanted.file !== open) return;
    const at = source.indexOf(wanted.at), word = /[A-Z]\w*/.exec(source.slice(at));
    const found = at < 0 || !word ? undefined : find(files, open, at + word.index);
    if (found) show(found);
    want(undefined);
  }, [wanted, open]);
  const attempt = (t: Try) => { touched.current = true; keep(); setPointer(undefined); if (t.file !== open) go(t.file); want(t); };

  // Once, when it comes into view: a pointer goes to the first word, and what the page is about is seen without doing anything.
  useEffect(() => {
    if (!auto) return;
    let stop = false;
    const seen = new IntersectionObserver(([e]) => {
      if (!e!.isIntersecting) return;
      seen.disconnect();
      ready().then(async () => {
        const t = tries[0]!, to = spot(source.indexOf(t.at) + t.at.length - 3);
        if (!calm.matches) {
          setPointer({ x: to.x + 260, y: to.y + 150 });
          await new Promise((done) => setTimeout(done, 500));
          if (stop || touched.current) return;
          setPointer({ x: to.x, y: to.y + 8 });
          await new Promise((done) => setTimeout(done, 1000));
        }
        if (!stop && !touched.current) want(t);
      });
    }, { threshold: 0.4 });
    seen.observe(root.current!);
    return () => { stop = true; seen.disconnect(); };
  }, []);

  const answer = async () => {
    setTip(undefined);
    for (let i = 1; i <= PROMPT.length; i++) {
      say(i);
      if (i === 3) setFiles((f) => ({ ...f, ...setup }));
      if (!calm.matches) await new Promise((done) => setTimeout(done, 900));
    }
    if (open !== tries[0]!.file) go(tries[0]!.file);
    want(tries[0]);
  };
  const reset = () => { keep(); setTip(undefined); say(0); setFiles(first); setOpen(opened); setCaret(0); };
  const code = useMemo(() => <Colored text={source} file={open} />, [source, open]);
  // The cursor is in a stylesheet: the component stays.
  const last = useRef<ReturnType<typeof near>>(undefined);
  last.current = near(files, open, caret) ?? last.current ?? near(files, opened, 0);

  return (
    <>
      <div class={"mock" + (side ? " with-side" : "")} ref={root} onPointerDown={() => { touched.current = true; setPointer(undefined); }} onKeyDown={(e) => e.key === "Escape" && setTip(undefined)}>
        {!side && (
          <div class="activity" aria-hidden="true">
            <Icon name="files" /><Icon name="search" /><Icon name="source" /><Icon name="debug" /><Icon name="extensions" /><i /><Icon name="account" /><Icon name="gear" />
          </div>
        )}
        {!side && (
          <div class="files" aria-hidden="true">
            <p>Explorer <Icon name="more" /></p>
            <b><Icon name="chevron" /> shop</b>
            {Object.keys(files).sort().map((f) => <button key={f} tabIndex={-1} data-open={f === open} onClick={() => go(f)}><FileIcon file={f} />{f}</button>)}
          </div>
        )}
        <div class="main-part">
        <div class="tabs" role="tablist">
          {Object.keys(files).map((f) => (
            <button key={f} role="tab" aria-selected={f === open} onClick={() => go(f)}><FileIcon file={f} />{f}<Icon name={files[f] !== (first[f] ?? setup?.[f]) ? "dot" : "close"} /></button>
          ))}
          <span class="actions" aria-hidden="true"><Icon name="preview" /><Icon name="split" /><Icon name="more" /></span>
          {side && <span class="aside"><Icon name="preview" />Preview<Icon name="close" /></span>}
        </div>
        <div class="body" ref={body}>
          <div class="code" onScroll={() => setTip(undefined)}>
            <div class="lines" aria-hidden="true">{source.split("\n").map((_, i) => i + 1).join("\n")}</div>
            <div class="text">
              <pre aria-hidden="true">{code}{"\n"}</pre>
              <span class="ruler" ref={ruler} aria-hidden="true">0123456789</span>
              <textarea
                ref={area} value={source} wrap="off" spellcheck={false} autocapitalize="off" autocomplete="off" aria-label={open + ", editable"}
                onInput={(e) => { touched.current = true; keep(); setTip(undefined); setCaret(e.currentTarget.selectionStart); setFiles({ ...files, [open]: e.currentTarget.value }); }}
                onMouseMove={move} onMouseLeave={() => (tip ? leave() : keep())}
                onSelect={(e) => setCaret(e.currentTarget.selectionStart)}
                onClick={(e) => { const at = offsetAt(e), found = side || at === undefined ? undefined : find(files, open, at); if (found) { keep(); show(found); } }}
              />
            </div>
          </div>
          {side && <Side files={files} of={last.current} />}
          {tip && <Hover key={tip.found.from} tip={tip} files={files} open={open} keep={keep} leave={leave} />}
          {pointer && <svg class="pointer" style={{ transform: `translate(${pointer.x}px, ${pointer.y}px)` }} width="18" height="24" viewBox="0 0 18 24" aria-hidden="true"><path d="M1 1v18l5-4 3 7 3-1-3-7h7z" fill="#fff" stroke="#111" stroke-width="1.4" stroke-linejoin="round" /></svg>}
        </div>
        </div>
        {setup && <div class="agent" role="log">{said ? PROMPT.slice(0, said).map((l) => <div key={l}>{l}</div>) : <div class="idle">Your coding agent waits for a prompt.</div>}</div>}
        <div class="status"><span><Icon name="remote" /> <Icon name="error" />0 <Icon name="warning" />0</span>{!side && <span>{changed ? "Unsaved changes count, too" : "Hover a component's name"} <Icon name="bell" /></span>}{side && <span>The code and the preview are both live <Icon name="bell" /></span>}</div>
      </div>
      <div class={"tries" + (side && !changed ? " none" : "")}>
        {setup && <button class="main" disabled={said > 0} onClick={answer}>Copy setup prompt and paste it</button>}
        {tries.length > 0 && <span>Show</span>}
        {tries.map((t) => <button key={t.label} onClick={() => attempt(t)}>{t.label}</button>)}
        {(changed || said === PROMPT.length) && <button onClick={reset}>Start over</button>}
      </div>
    </>
  );
};

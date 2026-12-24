import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, expect, test } from "vitest";
import { build, preview, type PreviewServer } from "vite";
import { Browser, findChrome, type Page } from "../../core/src/browser.ts";

const root = join(import.meta.dirname, "..");
const scratch = mkdtempSync(join(tmpdir(), "schaukasten-site-"));
let server: PreviewServer, browser: Browser, page: Page;
const run = <T>(fn: (arg: any) => T, arg?: unknown): Promise<Awaited<T>> => page.call(`(${fn})`, arg ?? null);
const until = (what: string, fn: (arg: any) => unknown, arg?: unknown) => expect.poll(() => run(fn, arg), { timeout: 10_000, message: what }).toBeTruthy();
const mouse = async (type: string, x: number, y: number) => page.send("Input.dispatchMouseEvent", { type, x, y, ...(type !== "mouseMoved" && { button: "left", clickCount: 1 }) });

const inChrome = test.skipIf(!findChrome());
beforeAll(async () => {
  if (!findChrome()) return;
  await build({ root, logLevel: "error", build: { outDir: join(scratch, "dist") } });
  server = await preview({ root, logLevel: "error", build: { outDir: join(scratch, "dist") }, preview: { host: "127.0.0.1", port: 0 } });
  browser = new Browser(join(scratch, "chrome"));
  page = await browser.page(1300, 1000);
  await page.send("Page.navigate", { url: `http://127.0.0.1:${(server.httpServer.address() as { port: number }).port}/` });
}, 60_000);
afterAll(async () => { browser?.kill(); await server?.close(); await new Promise((done) => setTimeout(done, 300)); rmSync(scratch, { recursive: true, force: true, maxRetries: 5 }); });

inChrome("shows the hover by itself", async () => {
  await until("the first hover", () => (document.querySelector("[data-example=hover] .hover .picture")?.shadowRoot?.querySelectorAll("button").length ?? 0) === 3);
});

inChrome("an edit that is not saved is in the next hover, with the mouse", async () => {
  const tab = (name: string) => run((name) => [...document.querySelectorAll<HTMLElement>("[data-example=hover] [role=tab]")].find((t) => t.textContent!.startsWith(name))!.click(), name);
  await tab("button.css");
  await until("the stylesheet", () => document.querySelector<HTMLTextAreaElement>("[data-example=hover] textarea")!.value.startsWith(".button"));
  await run(() => { const t = document.querySelector<HTMLTextAreaElement>("[data-example=hover] textarea")!; t.value = t.value.replace("#3f4bd1", "rebeccapurple"); t.dispatchEvent(new Event("input", { bubbles: true })); });
  await tab("Checkout.tsx");
  await until("the usage", () => document.querySelector<HTMLTextAreaElement>("[data-example=hover] textarea")!.value.includes("<form"));
  const [x, y] = await run(() => {
    const t = document.querySelector<HTMLTextAreaElement>("[data-example=hover] textarea")!;
    t.scrollIntoView({ block: "center" });
    const box = t.getBoundingClientRect(), width = document.querySelector("[data-example=hover] .ruler")!.getBoundingClientRect().width / 10;
    const row = t.value.split("\n").findIndex((l) => l.includes("Pay"));
    return [box.x + 7 * width, box.y + row * 21 + 10] as const;
  });
  await mouse("mouseMoved", x + 300, y + 60);
  await mouse("mouseMoved", x, y);
  await until("the button as it is used", () => {
    const b = document.querySelector("[data-example=hover] .hover .picture")?.shadowRoot?.querySelector("button");
    return b?.disabled && b.textContent === "One moment…" && getComputedStyle(b).backgroundColor === "rgb(102, 51, 153)";
  });
});

inChrome("the preview to the side is live", async () => {
  await until("the ratings", () => document.querySelector("[data-example=side] .picture")?.shadowRoot?.querySelectorAll("span").length === 3);
  const [x, y] = await run(() => {
    const star = document.querySelector("[data-example=side] .picture")!.shadowRoot!.querySelectorAll("button")[4]!;
    star.scrollIntoView({ block: "center" });
    const box = star.getBoundingClientRect();
    return [box.x + box.width / 2, box.y + box.height / 2] as const;
  });
  for (const type of ["mousePressed", "mouseReleased"]) await mouse(type, x, y);
  await until("five stars", () => document.querySelector("[data-example=side] .picture")!.shadowRoot!.querySelector("span")!.textContent === "5 of 5");
  await run(() => { const t = document.querySelector<HTMLTextAreaElement>("[data-example=side] textarea")!; t.value = t.value.replace("useState(3)", "useState(1)"); t.dispatchEvent(new Event("input", { bubbles: true })); });
  await until("the edit", () => document.querySelector("[data-example=side] .picture")!.shadowRoot!.querySelector("span")!.textContent === "1 of 5");
});

inChrome("a failing component says why, until the agent has set it up", async () => {
  await run(() => [...document.querySelectorAll<HTMLElement>("[data-example=setup] .tries button")].find((b) => b.textContent === "Price")!.click());
  await until("the reason", () => document.querySelector("[data-example=setup] .hover")?.textContent?.includes("No preview: Price needs a Shop around it"));
  await run(() => document.querySelector<HTMLElement>("[data-example=setup] .main")!.click());
  await until("the price", () => document.querySelector("[data-example=setup] .hover .picture")?.shadowRoot?.textContent?.includes("3.00 EUR"));
});

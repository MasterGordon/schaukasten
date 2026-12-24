import { render } from "preact";
import "@fontsource-variable/schibsted-grotesk/wght.css";
import "./page.css";
import { examples } from "./examples.ts";
import { Mock } from "./mock.tsx";

for (const at of document.querySelectorAll<HTMLElement>("[data-example]")) {
  at.replaceChildren();
  render(<Mock {...examples[at.dataset.example as keyof typeof examples]} />, at);
}

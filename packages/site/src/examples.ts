import type { Files } from "./run.ts";
export type Try = { label: string; file: string; at: string };
export type Example = { files: Files; open: string; tries: Try[]; side?: boolean; auto?: boolean; setup?: Files };

const hover: Example = {
  open: "Button.tsx", auto: true,
  tries: [{ label: "Button, where it is defined", file: "Button.tsx", at: "const Button" }, { label: "Button, where it is used", file: "Checkout.tsx", at: '<Button kind="danger"' }, { label: "Checkout", file: "Checkout.tsx", at: "const Checkout" }],
  files: {
    "Button.tsx": `import type { ReactNode } from "react";
import "./button.css";

type ButtonProps = {
  kind: "primary" | "quiet" | "danger";
  busy?: boolean;
  children: ReactNode;
};

export const Button = ({ kind, busy, children }: ButtonProps) => (
  <button className={"button " + kind} disabled={busy}>
    {busy ? "One moment…" : children}
  </button>
);
`,
    "Checkout.tsx": `import { Button } from "./Button";

export const Checkout = () => (
  <form className="row">
    <Button kind="quiet">Keep shopping</Button>
    <Button kind="danger">Empty the cart</Button>
    <Button kind="primary" busy>Pay</Button>
  </form>
);
`,
    "button.css": `.button {
  padding: 10px 18px;
  border: 0;
  border-radius: 8px;
  font: 600 15px system-ui;
}
.primary { background: #3f4bd1; color: white; }
.quiet { background: #e6e8f0; color: #23273a; }
.danger { background: #c8342b; color: white; }
.button:disabled { opacity: 0.55; }
.row { display: flex; flex-wrap: wrap; gap: 8px; }
`,
  },
};

const side: Example = {
  open: "Rating.tsx", side: true, tries: [],
  files: {
    "Rating.tsx": `import { useState } from "react";
import "./rating.css";

type RatingProps = {
  icon: "★" | "♥" | "●";
  size?: "small" | "large";
  locked?: boolean;
};

export const Rating = ({ icon, size, locked }: RatingProps) => {
  const [value, setValue] = useState(3);
  return (
    <div className={"rating " + size}>
      {[1, 2, 3, 4, 5].map((n) => (
        <button
          key={n}
          disabled={locked}
          className={n <= value ? "on" : ""}
          onClick={() => setValue(n)}
        >
          {icon}
        </button>
      ))}
      <span>{value} of 5</span>
    </div>
  );
};
`,
    "rating.css": `.rating { display: flex; align-items: center; font-size: 26px; }
.rating.small { font-size: 16px; }
.rating.large { font-size: 40px; }
.rating button {
  padding: 0 2px;
  border: 0;
  background: none;
  font: inherit;
  color: #cfd6d3;
  cursor: pointer;
}
.rating button.on { color: #e0912f; }
.rating span { margin-left: 12px; font-size: 14px; }
.dark .rating button { color: #46504c; }
.dark .rating button.on { color: #f2b84b; }
`,
  },
};

const setup: Example = {
  open: "Price.tsx", tries: [{ label: "Price", file: "Price.tsx", at: "const Price" }],
  files: {
    "Price.tsx": `import { useContext } from "react";
import { Shop } from "./shop";
import "./price.css";

export const Price = ({ amount }: { amount: number }) => {
  const shop = useContext(Shop);
  if (!shop) throw new Error("Price needs a Shop around it");
  return <b className="price">{amount}.00 {shop.currency}</b>;
};
`,
    "shop.tsx": `import { createContext } from "react";

type Settings = { currency: string };
export const Shop = createContext<Settings | null>(null);
`,
    "price.css": `.price { font: 700 30px system-ui; color: #c2521c; }
`,
  },
  setup: {
    ".schaukasten/wrapper.tsx": `import { Shop } from "../shop";

export default ({ children }) => (
  <Shop.Provider value={{ currency: "EUR" }}>
    {children}
  </Shop.Provider>
);
`,
  },
};
export const examples = { hover, side, setup };

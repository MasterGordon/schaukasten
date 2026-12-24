import { createElement as h, lazy, Suspense } from "react";
export default (load, options) => {
  const from = typeof load === "function" ? load : load.loader;
  const Inner = lazy(async () => { const m = await from(); return { default: m.default ?? m }; });
  const Loading = options?.loading;
  return Loading ? (props) => h(Suspense, { fallback: h(Loading) }, h(Inner, props)) : (props) => h(Inner, props);
};

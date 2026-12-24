import { createElement as h, forwardRef } from "react";
const Link = forwardRef(function Link({ href, as, replace, scroll, shallow, prefetch, passHref, legacyBehavior, onNavigate, locale, ...rest }, ref) {
  return legacyBehavior ? rest.children : h("a", { ...rest, ref, href: typeof href === "string" ? href : href?.pathname ?? "/" });
});
export default Link;
export const useLinkStatus = () => ({ pending: false });

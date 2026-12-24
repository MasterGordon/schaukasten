import { createElement as h, forwardRef } from "react";
const Image = forwardRef(function Image({ src, fill, priority, preload, quality, loader, placeholder, blurDataURL, unoptimized, ...rest }, ref) {
  const from = src?.default ?? src;
  return h("img", { ...rest, ref, src: from?.src ?? from, style: { ...(fill && { position: "absolute", inset: 0, width: "100%", height: "100%" }), ...rest.style } });
});
export default Image;

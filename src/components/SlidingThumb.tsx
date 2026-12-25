import React, { useLayoutEffect, useRef } from "react";

/**
 * The raised thumb of a segmented control. It takes the exact place of the
 * chosen button (its `.on` sibling), so buttons can be as wide as their labels.
 */
export const SlidingThumb: React.FC<{ value: string }> = ({ value }) => {
  const ref = useRef<HTMLSpanElement>(null);

  useLayoutEffect(() => {
    const thumb = ref.current;
    const group = thumb?.parentElement;
    if (!thumb || !group) return;
    const place = () => {
      const on = group.querySelector<HTMLElement>(":scope > .on");
      thumb.style.opacity = on ? "1" : "0";
      if (!on) return;
      thumb.style.width = `${on.offsetWidth}px`;
      thumb.style.transform = `translateX(${on.offsetLeft}px)`;
    };
    place();
    // Labels hide on narrow windows and fonts arrive late: both change widths.
    const ro = new ResizeObserver(place);
    for (const el of group.children) if (el !== thumb) ro.observe(el);
    return () => ro.disconnect();
  }, [value]);

  return <span ref={ref} className="seg-thumb" aria-hidden="true" />;
};

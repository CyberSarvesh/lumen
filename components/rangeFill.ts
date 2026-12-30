import type React from "react";

/** For a slider: calls `done` once it is let go of, or has been moved by a key. (`onMouseUp` alone leaves the keyboard out.) */
export const settles = (done?: () => void): Pick<React.DOMAttributes<HTMLInputElement>, "onPointerUp" | "onKeyUp"> => ({
  onPointerUp: done,
  onKeyUp: (e) => /^(Arrow|Page|Home|End)/.test(e.key) && done?.(),
});

/**
 * The slider track is painted up to `--fill` (see input[type="range"] in
 * app.css). Pass the slider's value so the lit part ends at the thumb.
 */
export function rangeFill(value: number, min: number, max: number): React.CSSProperties {
  const pct = max > min ? ((value - min) / (max - min)) * 100 : 0;
  return { ["--fill" as string]: `${Math.max(0, Math.min(100, pct))}%` };
}

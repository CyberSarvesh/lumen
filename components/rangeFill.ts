import type React from "react";

/**
 * The slider track is painted up to `--fill` (see input[type="range"] in
 * app.css). Pass the slider's value so the lit part ends at the thumb.
 */
export function rangeFill(value: number, min: number, max: number): React.CSSProperties {
  const pct = max > min ? ((value - min) / (max - min)) * 100 : 0;
  return { ["--fill" as string]: `${Math.max(0, Math.min(100, pct))}%` };
}

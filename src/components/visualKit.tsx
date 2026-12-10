// Shared pieces for every drawing: frame maths, axes, legend, colours.
import React from "react";
import { niceTicks } from "../lib/visual";
export const COLORS = ["var(--canvas-curve)", "var(--canvas-tangent)", "var(--canvas-height)", "var(--shadow)", "var(--k3500)", "var(--k1800)"];
export const W = 640;

export const fmt = (v: number) => {
  if (!isFinite(v)) return "—";
  const a = Math.abs(v);
  if (a !== 0 && (a < 1e-3 || a >= 1e5)) return v.toExponential(2);
  return String(+v.toPrecision(4));
};
// ------------------------------------------------------------------ shared

export interface Frame {
  x0: number;
  x1: number;
  y0: number;
  y1: number;
  h: number;
  m: { l: number; r: number; t: number; b: number };
}
export const X = (f: Frame, x: number) => f.m.l + ((x - f.x0) / (f.x1 - f.x0)) * (W - f.m.l - f.m.r);
export const Y = (f: Frame, y: number) => f.h - f.m.b - ((y - f.y0) / (f.y1 - f.y0)) * (f.h - f.m.t - f.m.b);
export const invX = (f: Frame, px: number) => f.x0 + ((px - f.m.l) / (W - f.m.l - f.m.r)) * (f.x1 - f.x0);

/** Grid, axes (through zero when in view) and tick labels. */
export const Axes: React.FC<{ f: Frame; xLabel?: string; yLabel?: string; xTicks?: number[]; yTicks?: number[] }> = ({ f, xLabel, yLabel, xTicks, yTicks }) => {
  const xt = xTicks ?? niceTicks(f.x0, f.x1, 8);
  const yt = yTicks ?? niceTicks(f.y0, f.y1, 5);
  const ax = f.y0 <= 0 && f.y1 >= 0 ? Y(f, 0) : f.h - f.m.b;
  const ay = f.x0 <= 0 && f.x1 >= 0 ? X(f, 0) : f.m.l;
  return (
    <g className="lv-axes">
      {xt.map((t) => (
        <line key={`gx${t}`} className="lv-grid" x1={X(f, t)} x2={X(f, t)} y1={f.m.t} y2={f.h - f.m.b} />
      ))}
      {yt.map((t) => (
        <line key={`gy${t}`} className="lv-grid" x1={f.m.l} x2={W - f.m.r} y1={Y(f, t)} y2={Y(f, t)} />
      ))}
      <line className="lv-axis" x1={f.m.l} x2={W - f.m.r} y1={ax} y2={ax} />
      <line className="lv-axis" x1={ay} x2={ay} y1={f.m.t} y2={f.h - f.m.b} />
      {xt.map((t) => (
        <text key={`tx${t}`} className="lv-tick" x={X(f, t)} y={f.h - f.m.b + 15} textAnchor="middle">
          {fmt(t)}
        </text>
      ))}
      {yt.map((t) => (
        <text key={`ty${t}`} className="lv-tick" x={f.m.l - 6} y={Y(f, t) + 3.5} textAnchor="end">
          {fmt(t)}
        </text>
      ))}
      {xLabel && (
        <text className="lv-axis-label" x={W - f.m.r} y={f.h - 4} textAnchor="end">
          {xLabel}
        </text>
      )}
      {yLabel && (
        <text className="lv-axis-label" x={f.m.l + 4} y={f.m.t + 10}>
          {yLabel}
        </text>
      )}
    </g>
  );
};

export const Legend: React.FC<{ items: { label: string; color: string }[] }> = ({ items }) =>
  items.some((i) => i.label) ? (
    <ul className="lv-legend">
      {items
        .filter((i) => i.label)
        .map((i) => (
          <li key={i.label}>
            <span className="lv-swatch" style={{ background: i.color }} />
            {i.label}
          </li>
        ))}
    </ul>
  ) : null;

export const svgPoint = (svg: SVGSVGElement, e: React.PointerEvent) => {
  const r = svg.getBoundingClientRect();
  const vb = svg.viewBox.baseVal;
  return { x: ((e.clientX - r.left) / r.width) * vb.width, y: ((e.clientY - r.top) / r.height) * vb.height };
};


/** A range input whose lit track follows the thumb (the CSS reads --fill). Use it for every slider. */
export const Range: React.FC<React.InputHTMLAttributes<HTMLInputElement>> = ({ style, ...props }) => {
  const min = Number(props.min ?? 0);
  const max = Number(props.max ?? 100);
  const v = Number(props.value ?? (min + max) / 2);
  const pct = max > min ? Math.max(0, Math.min(100, ((v - min) / (max - min)) * 100)) : 0;
  return <input type="range" {...props} style={{ ...style, ["--fill" as string]: `${pct}%` }} />;
};

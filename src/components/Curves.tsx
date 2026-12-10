// Parametric and polar curves: x(t), y(t) or r(θ), drawn with equal scale on
// both axes (so a circle looks like a circle) and sliders for any parameter.

import React, { useMemo, useState } from "react";
import { equalView, type ParametricSpec } from "../lib/shapes";
import { Axes, COLORS, Legend, W, X, Y, type Frame } from "./visualKit";
import type { Params } from "../lib/expr";

const N = 600;

export const CurvesVisual: React.FC<{ spec: ParametricSpec }> = ({ spec }) => {
  const [env, setEnv] = useState<Params>(() => Object.fromEntries(spec.sliders.map((s) => [s.name, s.value])));

  const samples = useMemo(
    () =>
      spec.curves.map((c) =>
        Array.from({ length: N + 1 }, (_, i) => {
          const t = spec.t[0] + (i / N) * (spec.t[1] - spec.t[0]);
          return [c.x(t, env), c.y(t, env)] as [number, number];
        })
      ),
    [spec, env]
  );

  const frame: Frame = useMemo(() => {
    let view = spec.view;
    if (!view) {
      const pts = samples.flat().filter(([x, y]) => isFinite(x) && isFinite(y));
      const xs = pts.map((p) => p[0]).sort((a, b) => a - b);
      const ys = pts.map((p) => p[1]).sort((a, b) => a - b);
      const q = (a: number[], f: number) => a[Math.min(a.length - 1, Math.max(0, Math.round(f * (a.length - 1))))] ?? 0;
      // Include the origin so the axes show, and ignore the wildest 1% (poles).
      view = equalView({ x0: Math.min(q(xs, 0.01), 0), x1: Math.max(q(xs, 0.99), 0), y0: Math.min(q(ys, 0.01), 0), y1: Math.max(q(ys, 0.99), 0) });
    }
    const aspect = (view.x[1] - view.x[0]) / (view.y[1] - view.y[0]);
    const H = Math.round(Math.min(460, Math.max(220, (W - 60) / aspect + 46)));
    return { x0: view.x[0], x1: view.x[1], y0: view.y[0], y1: view.y[1], h: H, m: { l: 36, r: 12, t: 12, b: 26 } };
  }, [spec.view, samples]);

  const d = (pts: [number, number][]) => {
    let out = "";
    let pen = false;
    const jump = Math.max(frame.x1 - frame.x0, frame.y1 - frame.y0) * 0.5;
    let prev: [number, number] | null = null;
    for (const p of pts) {
      const ok = isFinite(p[0]) && isFinite(p[1]) && Math.abs(p[0]) < 1e6 && Math.abs(p[1]) < 1e6 && !(prev && Math.hypot(p[0] - prev[0], p[1] - prev[1]) > jump);
      prev = isFinite(p[0]) && isFinite(p[1]) ? p : null;
      if (!ok) {
        pen = false;
        continue;
      }
      out += `${pen ? "L" : "M"}${X(frame, p[0]).toFixed(1)},${Y(frame, p[1]).toFixed(1)}`;
      pen = true;
    }
    return out;
  };

  return (
    <>
      <svg className="lv-svg" viewBox={`0 0 ${W} ${frame.h}`} role="img" aria-label={`${spec.polar ? "Polar" : "Parametric"} curve ${spec.curves.map((c) => c.src).join(", ")}`}>
        <defs>
          <clipPath id="lvcurve-clip">
            <rect x={frame.m.l} y={frame.m.t} width={W - frame.m.l - frame.m.r} height={frame.h - frame.m.t - frame.m.b} />
          </clipPath>
        </defs>
        <Axes f={frame} />
        <g clipPath="url(#lvcurve-clip)">
          {samples.map((pts, i) => (
            <path key={i} className="lv-curve" d={d(pts)} style={{ stroke: COLORS[i % COLORS.length] }} />
          ))}
        </g>
      </svg>
      <Legend items={spec.curves.map((c, i) => ({ label: c.label, color: COLORS[i % COLORS.length] }))} />
      {spec.sliders.length > 0 && (
        <div className="lv-controls">
          {spec.sliders.map((s) => (
            <label key={s.name} className="lv-slider">
              <span>
                {s.label} = <b>{+env[s.name].toFixed(3)}</b>
              </span>
              <input type="range" min={s.min} max={s.max} step={s.step} value={env[s.name]} onChange={(e) => setEnv({ ...env, [s.name]: Number(e.target.value) })} aria-label={s.label} />
            </label>
          ))}
        </div>
      )}
    </>
  );
};

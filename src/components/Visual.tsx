// Draws a ```visual block: function plots, charts, vectors and diagrams, all
// interactive. The spec language lives in lib/visual.ts.

import React, { useMemo, useRef, useState } from "react";
import { layoutDiagram, niceTicks, normalize, type ChartSpec, type DiagramSpec, type FunctionSpec, type VectorsSpec } from "../lib/visual";
import type { Params } from "../lib/expr";

const COLORS = ["var(--canvas-curve)", "var(--canvas-tangent)", "var(--canvas-height)", "var(--shadow)", "var(--k3500)", "var(--k1800)"];
const W = 640;

const fmt = (v: number) => {
  if (!isFinite(v)) return "—";
  const a = Math.abs(v);
  if (a !== 0 && (a < 1e-3 || a >= 1e5)) return v.toExponential(2);
  return String(+v.toPrecision(4));
};

/** A ```visual block's source → a drawing, or a gentle note saying what's wrong. */
export const Visual: React.FC<{ source: string }> = ({ source }) => {
  const parsed = useMemo(() => normalize(source), [source]);
  if (!parsed.ok) {
    return (
      <figure className="lumen-visual is-error" role="note">
        <figcaption>Couldn't draw this: {parsed.error}</figcaption>
        <details>
          <summary>Show the source</summary>
          <pre>{source}</pre>
        </details>
      </figure>
    );
  }
  const s = parsed.spec;
  return (
    <figure className="lumen-visual" data-type={s.type}>
      {s.title && <figcaption className="lumen-visual-title">{s.title}</figcaption>}
      {s.type === "function" ? (
        <FunctionVisual spec={s} />
      ) : s.type === "chart" ? (
        <ChartVisual spec={s} />
      ) : s.type === "vectors" ? (
        <VectorsVisual spec={s} />
      ) : (
        <DiagramVisual spec={s} />
      )}
    </figure>
  );
};

// ------------------------------------------------------------------ shared

interface Frame {
  x0: number;
  x1: number;
  y0: number;
  y1: number;
  h: number;
  m: { l: number; r: number; t: number; b: number };
}
const X = (f: Frame, x: number) => f.m.l + ((x - f.x0) / (f.x1 - f.x0)) * (W - f.m.l - f.m.r);
const Y = (f: Frame, y: number) => f.h - f.m.b - ((y - f.y0) / (f.y1 - f.y0)) * (f.h - f.m.t - f.m.b);
const invX = (f: Frame, px: number) => f.x0 + ((px - f.m.l) / (W - f.m.l - f.m.r)) * (f.x1 - f.x0);

/** Grid, axes (through zero when in view) and tick labels. */
const Axes: React.FC<{ f: Frame; xLabel?: string; yLabel?: string; xTicks?: number[]; yTicks?: number[] }> = ({ f, xLabel, yLabel, xTicks, yTicks }) => {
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

const Legend: React.FC<{ items: { label: string; color: string }[] }> = ({ items }) =>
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

const svgPoint = (svg: SVGSVGElement, e: React.PointerEvent) => {
  const r = svg.getBoundingClientRect();
  const vb = svg.viewBox.baseVal;
  return { x: ((e.clientX - r.left) / r.width) * vb.width, y: ((e.clientY - r.top) / r.height) * vb.height };
};

// ------------------------------------------------------------------ functions

const FunctionVisual: React.FC<{ spec: FunctionSpec }> = ({ spec }) => {
  const [env, setEnv] = useState<Params>(() => Object.fromEntries(spec.sliders.map((s) => [s.name, s.value])));
  const [t0, setT0] = useState(spec.tangent);
  const [hover, setHover] = useState<number | null>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);
  const H = 300;
  const N = 300;

  const samples = useMemo(
    () =>
      spec.functions.map((fn) =>
        Array.from({ length: N + 1 }, (_, i) => {
          const x = spec.x[0] + (i / N) * (spec.x[1] - spec.x[0]);
          return [x, fn.f(x, env)] as [number, number];
        })
      ),
    [spec, env]
  );
  const frame: Frame = useMemo(() => {
    let [y0, y1] = spec.y ?? [Infinity, -Infinity];
    if (!spec.y) {
      const ys = samples.flat().map(([, y]) => y).filter((y) => isFinite(y)).sort((a, b) => a - b);
      // Ignore the wildest 2% at each end so a pole doesn't flatten the curve.
      const lo = ys[Math.floor(ys.length * 0.02)] ?? -1;
      const hi = ys[Math.ceil(ys.length * 0.98) - 1] ?? 1;
      const pad = (hi - lo || 2) * 0.12;
      y0 = Math.min(lo - pad, 0 - pad * 0.2);
      y1 = Math.max(hi + pad, 0 + pad * 0.2);
    }
    return { x0: spec.x[0], x1: spec.x[1], y0, y1, h: H, m: { l: 44, r: 16, t: 16, b: 30 } };
  }, [spec, samples]);

  const path = (pts: [number, number][]) => {
    let d = "";
    let pen = false;
    const span = frame.y1 - frame.y0;
    let prev: number | null = null;
    for (const [x, y] of pts) {
      const ok = isFinite(y) && y > frame.y0 - span * 4 && y < frame.y1 + span * 4 && !(prev !== null && Math.abs(y - prev) > span * 2);
      prev = isFinite(y) ? y : null;
      if (!ok) {
        pen = false;
        continue;
      }
      d += `${pen ? "L" : "M"}${X(frame, x).toFixed(1)},${Y(frame, y).toFixed(1)}`;
      pen = true;
    }
    return d;
  };

  const f0 = spec.functions[0].f;
  const area = useMemo(() => {
    if (!spec.shade) return null;
    const [a, b] = spec.shade;
    const n = 200;
    const h = (b - a) / n;
    let s = f0(a, env) + f0(b, env);
    for (let i = 1; i < n; i++) s += (i % 2 ? 4 : 2) * f0(a + i * h, env);
    return (s * h) / 3; // Simpson's rule
  }, [spec.shade, f0, env]);

  const slope = t0 === null ? null : (f0(t0 + 1e-4, env) - f0(t0 - 1e-4, env)) / 2e-4;
  const clipId = useMemo(() => `lvclip${Math.random().toString(36).slice(2, 8)}`, []);

  return (
    <>
      <svg
        ref={svgRef}
        className="lv-svg"
        viewBox={`0 0 ${W} ${H}`}
        role="img"
        aria-label={`Graph of ${spec.functions.map((f) => f.expr).join(", ")}`}
        onPointerMove={(e) => {
          const p = svgPoint(e.currentTarget, e);
          const x = invX(frame, p.x);
          setHover(x >= frame.x0 && x <= frame.x1 ? x : null);
        }}
        onPointerLeave={() => setHover(null)}
      >
        <defs>
          <clipPath id={clipId}>
            <rect x={frame.m.l} y={frame.m.t} width={W - frame.m.l - frame.m.r} height={H - frame.m.t - frame.m.b} />
          </clipPath>
        </defs>
        <Axes f={frame} xLabel={spec.xLabel} yLabel={spec.yLabel} />
        <g clipPath={`url(#${clipId})`}>
          {spec.shade && (
            <path
              className="lv-shade"
              d={
                `M${X(frame, spec.shade[0])},${Y(frame, 0)}` +
                Array.from({ length: 81 }, (_, i) => {
                  const x = spec.shade![0] + (i / 80) * (spec.shade![1] - spec.shade![0]);
                  const y = f0(x, env);
                  return `L${X(frame, x).toFixed(1)},${Y(frame, isFinite(y) ? y : 0).toFixed(1)}`;
                }).join("") +
                `L${X(frame, spec.shade[1])},${Y(frame, 0)}Z`
              }
            />
          )}
          {samples.map((pts, i) => (
            <path key={i} className="lv-curve" d={path(pts)} style={{ stroke: COLORS[i % COLORS.length] }} />
          ))}
          {t0 !== null && slope !== null && isFinite(slope) && (
            <line
              className="lv-tangent"
              x1={X(frame, frame.x0)}
              y1={Y(frame, f0(t0, env) + slope * (frame.x0 - t0))}
              x2={X(frame, frame.x1)}
              y2={Y(frame, f0(t0, env) + slope * (frame.x1 - t0))}
            />
          )}
        </g>
        {t0 !== null && isFinite(f0(t0, env)) && <circle className="lv-dot" cx={X(frame, t0)} cy={Y(frame, f0(t0, env))} r={5} style={{ fill: COLORS[1] }} />}
        {spec.points.map((p, i) => {
          const y = p.y ?? f0(p.x, env);
          if (!isFinite(y)) return null;
          return (
            <g key={i}>
              <circle className="lv-dot" cx={X(frame, p.x)} cy={Y(frame, y)} r={4.5} />
              {p.label && (
                <text className="lv-point-label" x={X(frame, p.x) + 7} y={Y(frame, y) - 7}>
                  {p.label}
                </text>
              )}
            </g>
          );
        })}
        {hover !== null && (
          <g className="lv-hover" pointerEvents="none">
            <line x1={X(frame, hover)} x2={X(frame, hover)} y1={frame.m.t} y2={H - frame.m.b} />
            {spec.functions.map((fn, i) => {
              const y = fn.f(hover, env);
              return isFinite(y) && y >= frame.y0 && y <= frame.y1 ? (
                <circle key={i} cx={X(frame, hover)} cy={Y(frame, y)} r={3.5} style={{ fill: COLORS[i % COLORS.length] }} />
              ) : null;
            })}
          </g>
        )}
        {area !== null && (
          <text className="lv-note" x={W - frame.m.r - 6} y={frame.m.t + 14} textAnchor="end">
            area ≈ {fmt(area)}
          </text>
        )}
      </svg>
      <div className="lv-readout" aria-live="polite">
        {hover !== null ? (
          <>
            {spec.variable} = {fmt(hover)}
            {spec.functions.map((fn, i) => (
              <span key={i} style={{ color: COLORS[i % COLORS.length] }}>
                {" "}
                · {fn.label || "y"} = {fmt(fn.f(hover, env))}
              </span>
            ))}
          </>
        ) : t0 !== null && slope !== null ? (
          <>
            At {spec.variable} = {fmt(t0)}: height {fmt(f0(t0, env))}, slope {fmt(slope)}
          </>
        ) : (
          <span className="lv-hint">Point at the graph to read values.</span>
        )}
      </div>
      {(spec.sliders.length > 0 || t0 !== null) && (
        <div className="lv-controls">
          {spec.sliders.map((s) => (
            <label key={s.name} className="lv-slider">
              <span>
                {s.label} = <b>{fmt(env[s.name])}</b>
              </span>
              <input
                type="range"
                min={s.min}
                max={s.max}
                step={s.step}
                value={env[s.name]}
                style={{ ["--fill" as string]: `${((env[s.name] - s.min) / (s.max - s.min)) * 100}%` }}
                onChange={(e) => setEnv({ ...env, [s.name]: parseFloat(e.target.value) })}
              />
            </label>
          ))}
          {t0 !== null && (
            <label className="lv-slider">
              <span>
                tangent at {spec.variable} = <b>{fmt(t0)}</b>
              </span>
              <input
                type="range"
                min={spec.x[0]}
                max={spec.x[1]}
                step={(spec.x[1] - spec.x[0]) / 200}
                value={t0}
                style={{ ["--fill" as string]: `${((t0 - spec.x[0]) / (spec.x[1] - spec.x[0])) * 100}%` }}
                onChange={(e) => setT0(parseFloat(e.target.value))}
              />
            </label>
          )}
        </div>
      )}
      <Legend items={spec.functions.map((fn, i) => ({ label: fn.label, color: COLORS[i % COLORS.length] }))} />
    </>
  );
};

// ------------------------------------------------------------------ charts

const ChartVisual: React.FC<{ spec: ChartSpec }> = ({ spec }) => {
  const [hover, setHover] = useState<number | null>(null);
  const H = 280;
  const scatter = spec.kind === "scatter";
  const n = spec.labels.length;

  const frame: Frame = useMemo(() => {
    const ys = spec.series.flatMap((s) => (scatter && s.points.length ? s.points.map((p) => p[1]) : s.data));
    let y0 = Math.min(0, ...ys);
    let y1 = Math.max(0, ...ys);
    const pad = (y1 - y0 || 1) * 0.1;
    if (y0 < 0) y0 -= pad;
    y1 += pad;
    let x0 = -0.5;
    let x1 = n - 0.5;
    if (scatter) {
      const xs = spec.series.flatMap((s) => (s.points.length ? s.points.map((p) => p[0]) : s.data.map((_, i) => i + 1)));
      const lo = Math.min(...xs);
      const hi = Math.max(...xs);
      const px = (hi - lo || 1) * 0.08;
      x0 = lo - px;
      x1 = hi + px;
      const ylo = Math.min(...ys);
      if (ylo > 0) y0 = Math.max(0, ylo - pad * 3);
    }
    return { x0, x1, y0, y1, h: H, m: { l: 48, r: 14, t: 14, b: 32 } };
  }, [spec, scatter, n]);

  const xTicks = scatter ? undefined : [];
  const bw = ((W - frame.m.l - frame.m.r) / Math.max(n, 1)) * 0.78;
  const k = spec.series.length;

  return (
    <>
      <svg
        className="lv-svg"
        viewBox={`0 0 ${W} ${H}`}
        role="img"
        aria-label={`${spec.kind} chart of ${spec.series.map((s) => s.label || "values").join(", ")}`}
        onPointerMove={(e) => {
          if (scatter) return;
          const p = svgPoint(e.currentTarget, e);
          const i = Math.round(invX(frame, p.x));
          setHover(i >= 0 && i < n ? i : null);
        }}
        onPointerLeave={() => setHover(null)}
      >
        <Axes f={frame} xLabel={spec.xLabel} yLabel={spec.yLabel} xTicks={xTicks} />
        {!scatter &&
          spec.labels.map((l, i) => (
            <text key={i} className="lv-tick" x={X(frame, i)} y={H - frame.m.b + 15} textAnchor="middle">
              {n > 14 && i % Math.ceil(n / 14) ? "" : String(l)}
            </text>
          ))}
        {hover !== null && !scatter && <rect className="lv-band" x={X(frame, hover - 0.5)} y={frame.m.t} width={X(frame, 0.5) - X(frame, -0.5)} height={H - frame.m.t - frame.m.b} />}
        {spec.series.map((s, si) => {
          const color = COLORS[si % COLORS.length];
          if (spec.kind === "bar")
            return s.data.map((v, i) => {
              const x = X(frame, i) - bw / 2 + (bw / k) * si;
              const y = Y(frame, Math.max(v, 0));
              return <rect key={`${si}-${i}`} className="lv-bar" x={x} y={y} width={Math.max(1, bw / k - 2)} height={Math.abs(Y(frame, 0) - Y(frame, v))} style={{ fill: color }} />;
            });
          if (scatter) {
            const pts = s.points.length ? s.points : s.data.map((v, i) => [i + 1, v] as [number, number]);
            return pts.map(([x, y], i) => <circle key={`${si}-${i}`} className="lv-scatter" cx={X(frame, x)} cy={Y(frame, y)} r={4} style={{ fill: color }} />);
          }
          return (
            <g key={si}>
              <path className="lv-curve" style={{ stroke: color }} d={s.data.map((v, i) => `${i ? "L" : "M"}${X(frame, i).toFixed(1)},${Y(frame, v).toFixed(1)}`).join("")} />
              {s.data.map((v, i) => (
                <circle key={i} cx={X(frame, i)} cy={Y(frame, v)} r={hover === i ? 4.5 : 3} style={{ fill: color }} />
              ))}
            </g>
          );
        })}
      </svg>
      <div className="lv-readout" aria-live="polite">
        {hover !== null ? (
          <>
            <b>{String(spec.labels[hover])}</b>
            {spec.series.map((s, i) => (
              <span key={i} style={{ color: COLORS[i % COLORS.length] }}>
                {" "}
                · {s.label || "value"} {fmt(s.data[hover] ?? NaN)}
              </span>
            ))}
          </>
        ) : (
          <span className="lv-hint">{scatter ? " " : "Point at the chart to read values."}</span>
        )}
      </div>
      <Legend items={spec.series.map((s, i) => ({ label: s.label, color: COLORS[i % COLORS.length] }))} />
    </>
  );
};

// ------------------------------------------------------------------ vectors

const VectorsVisual: React.FC<{ spec: VectorsSpec }> = ({ spec }) => {
  const [vs, setVs] = useState(spec.vectors);
  const [drag, setDrag] = useState<number | null>(null);
  const H = 360;
  const r = spec.range;
  // Square: the plot is H tall, so make it H wide too, centred.
  const side = H - 40;
  const mx = (W - side) / 2;
  const frame: Frame = { x0: -r, x1: r, y0: -r, y1: r, h: H, m: { l: mx, r: mx, t: 20, b: 20 } };
  const sum = vs.reduce((s, v) => [s[0] + v.x, s[1] + v.y], [0, 0]);
  const ticks = niceTicks(-r, r, 8);
  const ids = useMemo(() => Math.random().toString(36).slice(2, 8), []);

  const arrow = (fx: number, fy: number, x: number, y: number, color: string, key: string, label: string, dashed = false, i?: number) => (
    <g key={key}>
      <line
        className={`lv-vec ${dashed ? "is-sum" : ""}`}
        x1={X(frame, fx)}
        y1={Y(frame, fy)}
        x2={X(frame, fx + x)}
        y2={Y(frame, fy + y)}
        style={{ stroke: color }}
        markerEnd={`url(#lvarrow-${ids}-${key})`}
      />
      <defs>
        <marker id={`lvarrow-${ids}-${key}`} viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
          <path d="M0,0 L10,5 L0,10 z" style={{ fill: color }} />
        </marker>
      </defs>
      <text className="lv-point-label" x={X(frame, fx + x / 2) + 8} y={Y(frame, fy + y / 2) - 8} style={{ fill: color }}>
        {label}
      </text>
      {i !== undefined && (
        <circle
          className="lv-handle"
          cx={X(frame, fx + x)}
          cy={Y(frame, fy + y)}
          r={9}
          onPointerDown={(e) => {
            (e.target as Element).setPointerCapture(e.pointerId);
            setDrag(i);
          }}
        >
          <title>Drag to change {label}</title>
        </circle>
      )}
    </g>
  );

  return (
    <>
      <svg
        className="lv-svg"
        viewBox={`0 0 ${W} ${H}`}
        role="img"
        aria-label={`Vectors ${vs.map((v) => `${v.label} = (${fmt(v.x)}, ${fmt(v.y)})`).join(", ")}`}
        onPointerMove={(e) => {
          if (drag === null) return;
          const p = svgPoint(e.currentTarget, e);
          const v = vs[drag];
          const tx = Math.round(invX(frame, p.x) * 4) / 4;
          const ty = Math.round((r - ((p.y - frame.m.t) / side) * 2 * r) * 4) / 4;
          const next = [...vs];
          next[drag] = { ...v, x: Math.max(-r, Math.min(r, tx)) - v.from[0], y: Math.max(-r, Math.min(r, ty)) - v.from[1] };
          setVs(next);
        }}
        onPointerUp={() => setDrag(null)}
      >
        <Axes f={frame} xTicks={ticks} yTicks={ticks} />
        {spec.sum && vs.length > 1 && (() => {
          // tip to tail, faint, then the resultant
          let at: [number, number] = [0, 0];
          return (
            <>
              {vs.slice(1).map((v, i) => {
                at = [at[0] + vs[i].x, at[1] + vs[i].y];
                return <line key={`tt${i}`} className="lv-ghost" x1={X(frame, at[0])} y1={Y(frame, at[1])} x2={X(frame, at[0] + v.x)} y2={Y(frame, at[1] + v.y)} />;
              })}
              {arrow(0, 0, sum[0], sum[1], "var(--text-soft)", "sum", "sum", true)}
            </>
          );
        })()}
        {vs.map((v, i) => arrow(v.from[0], v.from[1], v.x, v.y, COLORS[i % COLORS.length], `v${i}`, v.label, false, i))}
      </svg>
      <div className="lv-readout">
        {vs.map((v, i) => (
          <span key={i} style={{ color: COLORS[i % COLORS.length] }}>
            {i ? " · " : ""}
            {v.label} = ({fmt(v.x)}, {fmt(v.y)}), |{v.label}| = {fmt(Math.hypot(v.x, v.y))}
          </span>
        ))}
        {spec.sum && vs.length > 1 && (
          <span>
            {" "}
            · sum = ({fmt(sum[0])}, {fmt(sum[1])})
          </span>
        )}
        <span className="lv-hint"> Drag a tip to change it.</span>
      </div>
    </>
  );
};

// ------------------------------------------------------------------ diagrams

const DiagramVisual: React.FC<{ spec: DiagramSpec }> = ({ spec }) => {
  const [hover, setHover] = useState<string | null>(null);
  const { layer, order, layers } = useMemo(() => layoutDiagram(spec), [spec]);
  const right = spec.direction === "right";
  const label = new Map(spec.nodes.map((n) => [n.id, n.label]));
  const boxW = (id: string) => Math.min(170, Math.max(56, (label.get(id) ?? id).length * 7.2 + 22));
  const boxH = 30;
  const maxPer = Math.max(...layers.map((l) => l.length));
  // Spacing: across layers and within a layer.
  const along = right ? Math.min(190, (W - 40) / Math.max(layers.length, 1)) : 74;
  const across = right ? 50 : Math.min(180, (W - 40) / Math.max(maxPer, 1));
  const H = right ? Math.max(120, maxPer * across + 30) : layers.length * along + 20;
  const pos = (id: string) => {
    const li = layer.get(id)!;
    const count = layers[li].length;
    const j = order.get(id)!;
    if (right) {
      const x = 20 + li * along + along / 2;
      const y = H / 2 + (j - (count - 1) / 2) * across;
      return { x, y };
    }
    const x = W / 2 + (j - (count - 1) / 2) * across;
    const y = 20 + li * along + boxH / 2;
    return { x, y };
  };
  const lit = (e: { from: string; to: string }) => !hover || e.from === hover || e.to === hover;
  const ids = useMemo(() => Math.random().toString(36).slice(2, 8), []);

  return (
    <svg className="lv-svg" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Diagram: ${spec.edges.map((e) => `${label.get(e.from)} to ${label.get(e.to)}`).join("; ")}`}>
      <defs>
        <marker id={`lvd-${ids}`} viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
          <path d="M0,0 L10,5 L0,10 z" className="lv-arrowhead" />
        </marker>
      </defs>
      {spec.edges.map((e, i) => {
        const a = pos(e.from);
        const b = pos(e.to);
        const ax = right ? a.x + boxW(e.from) / 2 : a.x;
        const ay = right ? a.y : a.y + boxH / 2;
        const bx = right ? b.x - boxW(e.to) / 2 : b.x;
        const by = right ? b.y : b.y - boxH / 2;
        const c = right ? Math.max(30, Math.abs(bx - ax) / 2) : Math.max(24, Math.abs(by - ay) / 2);
        const d = right ? `M${ax},${ay} C${ax + c},${ay} ${bx - c},${by} ${bx},${by}` : `M${ax},${ay} C${ax},${ay + c} ${bx},${by - c} ${bx},${by}`;
        return (
          <g key={i} className={`lv-edge ${lit(e) ? "" : "is-dim"}`}>
            <path d={d} markerEnd={`url(#lvd-${ids})`} />
            {e.label && (
              <text className="lv-edge-label" x={(ax + bx) / 2} y={(ay + by) / 2 - 5} textAnchor="middle">
                {e.label}
              </text>
            )}
          </g>
        );
      })}
      {spec.nodes.map((n) => {
        const p = pos(n.id);
        const w = boxW(n.id);
        const near = !hover || hover === n.id || spec.edges.some((e) => (e.from === hover && e.to === n.id) || (e.to === hover && e.from === n.id));
        const text = n.label.length > 22 ? `${n.label.slice(0, 21)}…` : n.label;
        return (
          <g key={n.id} className={`lv-node ${near ? "" : "is-dim"} ${hover === n.id ? "is-hover" : ""}`} onPointerEnter={() => setHover(n.id)} onPointerLeave={() => setHover(null)}>
            <rect x={p.x - w / 2} y={p.y - boxH / 2} width={w} height={boxH} rx={8} />
            <text x={p.x} y={p.y + 4} textAnchor="middle">
              {text}
            </text>
            {text !== n.label && <title>{n.label}</title>}
          </g>
        );
      })}
    </svg>
  );
};

export default Visual;

// Arrows and lines for vector, slope and electric fields. Drag charges,
// click to draw where something would flow, move the sliders.

import React, { useMemo, useRef, useState } from "react";
import { fieldAt, seeds, trace, type Charge, type FieldSpec } from "../lib/field";
import { Axes, COLORS, W, X, Y, fmt, invX, svgPoint, type Frame } from "./visualKit";

type Vec = [number, number];

export const FieldVisual: React.FC<{ spec: FieldSpec }> = ({ spec }) => {
  const [env, setEnv] = useState<Record<string, number>>(() => Object.fromEntries(spec.sliders.map((s) => [s.name, s.value])));
  const [charges, setCharges] = useState<Charge[]>(spec.charges);
  const [clicks, setClicks] = useState<Vec[]>([]);
  const [drag, setDrag] = useState<number | null>(null);
  const svg = useRef<SVGSVGElement | null>(null);

  const frame: Frame = useMemo(() => {
    const aspect = (spec.x[1] - spec.x[0]) / (spec.y[1] - spec.y[0]);
    const H = Math.round(Math.min(460, Math.max(220, (W - 52) / aspect + 38)));
    return { x0: spec.x[0], x1: spec.x[1], y0: spec.y[0], y1: spec.y[1], h: H, m: { l: 36, r: 14, t: 12, b: 26 } };
  }, [spec]);
  const px = (p: Vec) => X(frame, p[0]);
  const py = (p: Vec) => Y(frame, p[1]);

  const arrows = useMemo(() => {
    const cols = spec.density;
    const rows = Math.max(3, Math.round((cols * (spec.y[1] - spec.y[0])) / (spec.x[1] - spec.x[0])));
    const out: { p: Vec; d: Vec; m: number }[] = [];
    for (let i = 0; i < cols; i++)
      for (let j = 0; j < rows; j++) {
        const x = spec.x[0] + ((i + 0.5) / cols) * (spec.x[1] - spec.x[0]);
        const y = spec.y[0] + ((j + 0.5) / rows) * (spec.y[1] - spec.y[0]);
        if (spec.kind === "charges" && charges.some((c) => Math.hypot(x - c.x, y - c.y) < 0.35)) continue;
        const [fx, fy] = fieldAt(spec, env, x, y, charges);
        const m = Math.hypot(fx, fy);
        if (isFinite(m) && m > 1e-12) out.push({ p: [x, y], d: [fx / m, fy / m], m });
      }
    return out;
  }, [spec, env, charges]);
  const ref = useMemo(() => {
    const ms = arrows.map((a) => a.m).sort((a, b) => a - b);
    return ms[Math.floor(ms.length * 0.9)] || 1;
  }, [arrows]);
  const cell = ((W - frame.m.l - frame.m.r) / spec.density) * 0.8;

  const lines = useMemo(() => {
    if (!spec.lines) return [] as Vec[][];
    const out: Vec[][] = [];
    const starts = [...seeds(spec, charges), ...clicks.map((p) => ({ p, dir: 1 as const }))];
    for (const s of starts) {
      out.push(trace(spec, env, s.p[0], s.p[1], s.dir, spec.kind === "charges" ? 700 : 400, charges));
      if (spec.kind === "slope" || clicks.some((c) => c === s.p)) out.push(trace(spec, env, s.p[0], s.p[1], -1, 400, charges));
    }
    return out;
  }, [spec, env, charges, clicks]);

  const world = (e: React.PointerEvent): Vec => {
    const q = svgPoint(svg.current!, e);
    return [invX(frame, q.x), frame.y1 - ((q.y - frame.m.t) / (frame.h - frame.m.t - frame.m.b)) * (frame.y1 - frame.y0)];
  };

  return (
    <>
      <svg
        ref={svg}
        className="lv-svg"
        viewBox={`0 0 ${W} ${frame.h}`}
        role="img"
        aria-label={`${spec.kind} field`}
        onPointerMove={(e) => {
          if (drag === null) return;
          const [x, y] = world(e);
          setCharges((cs) => cs.map((c, i) => (i === drag ? { ...c, x: Math.round(x * 10) / 10, y: Math.round(y * 10) / 10 } : c)));
        }}
        onPointerUp={() => setDrag(null)}
        onPointerLeave={() => setDrag(null)}
        onClick={(e) => {
          if (spec.kind === "charges" || drag !== null) return;
          const [x, y] = world(e as unknown as React.PointerEvent);
          if (x < frame.x0 || x > frame.x1 || y < frame.y0 || y > frame.y1) return;
          setClicks((cs) => [...cs.slice(-5), [x, y]]);
        }}
      >
        <defs>
          <clipPath id="lvfield-clip">
            <rect x={frame.m.l} y={frame.m.t} width={W - frame.m.l - frame.m.r} height={frame.h - frame.m.t - frame.m.b} />
          </clipPath>
        </defs>
        <Axes f={frame} />
        <g clipPath="url(#lvfield-clip)">
          {arrows.map((a, i) => {
            const half = (spec.kind === "slope" ? cell * 0.42 : cell * 0.45);
            const x1 = px(a.p) - a.d[0] * half;
            const y1 = py(a.p) + a.d[1] * half;
            const x2 = px(a.p) + a.d[0] * half;
            const y2 = py(a.p) - a.d[1] * half;
            const alpha = spec.kind === "slope" ? 0.55 : 0.25 + 0.75 * Math.min(1, a.m / ref);
            const head = spec.kind === "slope" ? null : (
              <path d={`M${x2},${y2} l${-a.d[0] * 5 + a.d[1] * 3},${a.d[1] * 5 + a.d[0] * 3} M${x2},${y2} l${-a.d[0] * 5 - a.d[1] * 3},${a.d[1] * 5 - a.d[0] * 3}`} />
            );
            return (
              <g key={i} className="lv-field-arrow" style={{ opacity: alpha }}>
                <line x1={x1} y1={y1} x2={x2} y2={y2} />
                {head}
              </g>
            );
          })}
          {lines.map((l, i) => (
            <path key={i} className="lv-field-line" style={{ stroke: COLORS[i % 2 === 0 ? 1 : 2] }} d={l.map((p, k) => `${k ? "L" : "M"}${px(p).toFixed(1)},${py(p).toFixed(1)}`).join("")} />
          ))}
        </g>
        {clicks.map((p, i) => (
          <circle key={i} className="lv-geo-point" cx={px(p)} cy={py(p)} r={3.5} />
        ))}
        {spec.kind === "charges" &&
          charges.map((c, i) => (
            <g key={i}>
              <circle
                className={`lv-charge ${c.q > 0 ? "is-pos" : "is-neg"} ${spec.draggable ? "is-draggable" : ""}`}
                cx={px([c.x, c.y])}
                cy={py([c.x, c.y])}
                r={9 + Math.min(8, Math.abs(c.q) * 2)}
                tabIndex={spec.draggable ? 0 : undefined}
                aria-label={`Charge ${c.q > 0 ? "+" : ""}${c.q}${spec.draggable ? ", drag to move" : ""}`}
                onPointerDown={spec.draggable ? (e) => (e.currentTarget.setPointerCapture(e.pointerId), setDrag(i)) : undefined}
                onKeyDown={
                  spec.draggable
                    ? (e) => {
                        const s = (frame.x1 - frame.x0) / 40;
                        const d: Record<string, Vec> = { ArrowLeft: [-s, 0], ArrowRight: [s, 0], ArrowUp: [0, s], ArrowDown: [0, -s] };
                        if (d[e.key]) (e.preventDefault(), setCharges((cs) => cs.map((q, k) => (k === i ? { ...q, x: q.x + d[e.key][0], y: q.y + d[e.key][1] } : q))));
                      }
                    : undefined
                }
              />
              <text className="lv-charge-sign" x={px([c.x, c.y])} y={py([c.x, c.y]) + 5} textAnchor="middle">
                {c.q > 0 ? "+" : "−"}
              </text>
            </g>
          ))}
      </svg>
      {spec.kind === "charges" && spec.draggable && <p className="lv-note">Drag a charge. Lines run from + to −.</p>}
      {spec.kind !== "charges" && <p className="lv-note">Click anywhere to draw where it would {spec.kind === "slope" ? "lead" : "flow"}.</p>}
      {spec.sliders.length > 0 && (
        <div className="lv-controls">
          {spec.sliders.map((s) => (
            <label key={s.name} className="lv-slider">
              <span>
                {s.label} = <b>{fmt(env[s.name])}</b>
              </span>
              <input type="range" min={s.min} max={s.max} step={s.step} value={env[s.name]} onChange={(e) => setEnv({ ...env, [s.name]: Number(e.target.value) })} aria-label={s.label} />
            </label>
          ))}
        </div>
      )}
    </>
  );
};

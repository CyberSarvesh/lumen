// Draws a simulation described in a ```visual block ("type": "simulation"):
// the engine in lib/sim.ts steps the equations, and this turns the numbers
// into moving shapes, a live graph and sliders.

import React, { useEffect, useMemo, useRef, useState } from "react";
import { Pause, Play, RotateCcw } from "lucide-react";
import { Sim, type SimShape, type SimSpec } from "../lib/sim";
import { useInView } from "./simKit";
import { Axes, COLORS, Legend, W, X, Y, fmt, type Frame, Range } from "./visualKit";

const NAMED: Record<string, string> = {
  blue: COLORS[0],
  orange: COLORS[1],
  teal: COLORS[2],
  violet: COLORS[3],
  gold: COLORS[4],
  red: "#e5645a",
  green: "#6fcf8f",
  white: "var(--text)",
  gray: "var(--text-faint)",
};
const colorOf = (s: SimShape, i: number) => (s.color ? NAMED[s.color] ?? s.color : COLORS[i % COLORS.length]);
const finite = (v: number) => (isFinite(v) ? v : 0);
const TRAIL = 300;

interface Snap {
  env: Record<string, number>;
  t: number;
  done: boolean;
  error: string;
}

export const SimulationVisual: React.FC<{ spec: SimSpec }> = ({ spec }) => {
  const reduced = useMemo(() => typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches, []);
  const [params, setParams] = useState<Record<string, number>>(() => Object.fromEntries(spec.params.map((p) => [p.name, p.value])));
  const sim = useRef<Sim>(null as unknown as Sim);
  if (!sim.current) sim.current = new Sim(spec, params);
  const trails = useRef<Map<number, [number, number][]>>(new Map());
  const hist = useRef<{ t: number[]; s: number[][]; next: number }>({ t: [], s: spec.plot.map(() => []), next: 0 });
  const [running, setRunning] = useState(!reduced);
  const [speed, setSpeed] = useState(1);
  const [snap, setSnap] = useState<Snap>(() => take(sim.current));

  function take(s: Sim): Snap {
    return { env: { ...s.values() }, t: s.t, done: s.done, error: s.error };
  }
  const record = () => {
    const s = sim.current;
    const h = hist.current;
    const env = s.values();
    if (s.t >= h.next || h.t.length === 0) {
      h.t.push(s.t);
      spec.plot.forEach((p, i) => h.s[i].push(finite(p.f(env))));
      h.next = s.t + spec.duration / 400;
    }
    spec.shapes.forEach((sh, i) => {
      if (!sh.trail) return;
      const pts = trails.current.get(i) ?? [];
      pts.push([finite(sh.f.x(env)), finite(sh.f.y(env))]);
      if (pts.length > TRAIL) pts.shift();
      trails.current.set(i, pts);
    });
  };

  const restart = () => {
    sim.current.params = params;
    sim.current.reset();
    trails.current = new Map();
    hist.current = { t: [], s: spec.plot.map(() => []), next: 0 };
    record();
    setSnap(take(sim.current));
  };

  // First frame, so the shapes show before anything moves.
  useEffect(() => {
    record();
    setSnap(take(sim.current));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const inView = useInView();
  useEffect(() => {
    if (!running || !inView) return;
    let raf = 0;
    let last = performance.now();
    const frame = (now: number) => {
      const s = sim.current;
      const real = Math.max(0, Math.min(0.05, (now - last) / 1000));
      last = now;
      if (!s.done) {
        s.advance(real * speed * spec.rate);
        record();
        setSnap(take(s));
      }
      if (s.done) setRunning(false);
      else raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [running, speed, inView]);

  const setParam = (name: string, value: number) => {
    const next = { ...params, [name]: value };
    const s = sim.current;
    const restartIt = s.affectsStart(name, value);
    setParams(next);
    s.params = next;
    if (restartIt) {
      s.reset();
      trails.current = new Map();
      hist.current = { t: [], s: spec.plot.map(() => []), next: 0 };
      record();
      if (!running) setRunning(true);
    } else if (!running && !s.done) {
      setSnap(take(s));
    }
    setSnap(take(s));
  };

  const [vx0, vx1] = spec.view.x;
  const [vy0, vy1] = spec.view.y;
  const H = Math.round(Math.min(420, Math.max(180, (W * (vy1 - vy0)) / (vx1 - vx0))));
  const frame: Frame = { x0: vx0, x1: vx1, y0: vy0, y1: vy1, h: H, m: spec.axes ? { l: 36, r: 10, t: 10, b: 24 } : { l: 8, r: 8, t: 8, b: 8 } };
  const env = snap.env;
  const n = (f?: (e: Record<string, number>) => number) => (f ? finite(f(env)) : 0);
  const px = (v: number) => X(frame, v);
  const py = (v: number) => Y(frame, v);
  const scale = (W - frame.m.l - frame.m.r) / (vx1 - vx0);

  return (
    <>
      <svg className="lv-svg" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={spec.shapes.map((s) => s.label || s.kind).join(", ") || "Simulation"}>
        <defs>
          <marker id="lvsim-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
            <path d="M0,0 L10,5 L0,10 z" fill="context-stroke" />
          </marker>
        </defs>
        {spec.axes ? <Axes f={frame} /> : <rect className="lv-world" x={1} y={1} width={W - 2} height={H - 2} rx={8} />}
        {spec.shapes.map((s, i) => {
          const c = colorOf(s, i);
          if (s.kind === "circle") {
            const x = n(s.f.x);
            const y = n(s.f.y);
            const trail = trails.current.get(i);
            return (
              <g key={i}>
                {trail && trail.length > 1 && <path className="lv-trail" style={{ stroke: c }} d={trail.map(([a, b], k) => `${k ? "L" : "M"}${px(a).toFixed(1)},${py(b).toFixed(1)}`).join("")} />}
                <circle cx={px(x)} cy={py(y)} r={Math.max(2, n(s.f.r) * scale)} style={{ fill: c }} className="lv-body" />
                {s.label && (
                  <text className="lv-point-label" x={px(x) + Math.max(2, n(s.f.r) * scale) + 4} y={py(y) - 4}>
                    {s.label}
                  </text>
                )}
              </g>
            );
          }
          if (s.kind === "rect") {
            const x = n(s.f.x);
            const y = n(s.f.y);
            const w = n(s.f.w) * scale;
            const h = n(s.f.h) * scale;
            return <rect key={i} className="lv-body" x={px(x)} y={py(y) - h} width={Math.max(1, w)} height={Math.max(1, h)} rx={3} style={{ fill: c }} />;
          }
          if (s.kind === "text") {
            return (
              <text key={i} className="lv-sim-text" x={px(n(s.f.x))} y={py(n(s.f.y))}>
                {s.text}
                {s.value ? ` ${fmt(finite(s.value(env)))}` : ""}
              </text>
            );
          }
          const x1 = px(n(s.f.x1));
          const y1 = py(n(s.f.y1));
          const x2 = px(n(s.f.x2));
          const y2 = py(n(s.f.y2));
          if (s.kind === "spring") {
            const coils = Math.max(2, Math.min(30, Math.round(n(s.f.coils) || 8)));
            const dx = x2 - x1;
            const dy = y2 - y1;
            const len = Math.hypot(dx, dy) || 1;
            const nx = -dy / len;
            const ny = dx / len;
            const lead = Math.min(14, len * 0.15);
            let d = `M${x1.toFixed(1)},${y1.toFixed(1)}`;
            const ax = x1 + (dx / len) * lead;
            const ay = y1 + (dy / len) * lead;
            d += `L${ax.toFixed(1)},${ay.toFixed(1)}`;
            const body = Math.max(1, len - 2 * lead);
            for (let k = 1; k <= coils * 2; k++) {
              const f = k / (coils * 2);
              const amp = k === coils * 2 ? 0 : (k % 2 ? 1 : -1) * 7;
              d += `L${(ax + (dx / len) * body * f + nx * amp).toFixed(1)},${(ay + (dy / len) * body * f + ny * amp).toFixed(1)}`;
            }
            d += `L${x2.toFixed(1)},${y2.toFixed(1)}`;
            return <path key={i} className="lv-spring" d={d} style={{ stroke: c }} />;
          }
          return <line key={i} className="lv-rod" x1={x1} y1={y1} x2={x2} y2={y2} style={{ stroke: c }} markerEnd={s.kind === "arrow" ? "url(#lvsim-arrow)" : undefined} />;
        })}
      </svg>

      {spec.plot.length > 0 && <SimPlot spec={spec} hist={hist.current} now={snap.t} />}

      <div className="lv-sim-bar">
        <button type="button" className="btn lv-sim-btn" onClick={() => (snap.done ? (restart(), setRunning(true)) : setRunning(!running))} aria-label={running ? "Pause" : "Play"}>
          {running ? <Pause size={14} /> : <Play size={14} />} {running ? "Pause" : snap.done ? "Replay" : "Play"}
        </button>
        <button type="button" className="btn lv-sim-btn" onClick={() => (restart(), setRunning(false))} aria-label="Reset">
          <RotateCcw size={14} /> Reset
        </button>
        <label className="lv-sim-speed">
          Speed
          <select value={speed} onChange={(e) => setSpeed(Number(e.target.value))}>
            {[0.25, 0.5, 1, 2, 4].map((v) => (
              <option key={v} value={v}>
                {v}×
              </option>
            ))}
          </select>
        </label>
        <span className="lv-sim-time">t = {snap.t.toFixed(2)} s{snap.done && !snap.error ? " · done" : ""}</span>
      </div>
      {snap.error && <p className="lv-note lv-sim-error">{snap.error}</p>}
      {spec.readouts.length > 0 && (
        <div className="lv-readout">
          {spec.readouts.map((r) => (
            <span key={r}>
              {r} = <b>{fmt(env[r] ?? NaN)}</b>{" "}
            </span>
          ))}
        </div>
      )}
      {spec.params.length > 0 && (
        <div className="lv-controls">
          {spec.params.map((p) => (
            <label key={p.name} className="lv-slider">
              <span>
                {p.label} = <b>{fmt(params[p.name])}</b>
              </span>
              <Range min={p.min} max={p.max} step={p.step} value={params[p.name]} onChange={(e) => setParam(p.name, Number(e.target.value))} aria-label={p.label} />
            </label>
          ))}
        </div>
      )}
    </>
  );
};

const SimPlot: React.FC<{ spec: SimSpec; hist: { t: number[]; s: number[][] }; now: number }> = ({ spec, hist, now }) => {
  const H = 140;
  let lo = Infinity;
  let hi = -Infinity;
  for (const s of hist.s) for (const v of s) (lo = Math.min(lo, v)), (hi = Math.max(hi, v));
  if (!isFinite(lo)) (lo = -1), (hi = 1);
  const pad = (hi - lo || 2) * 0.12;
  const f: Frame = { x0: 0, x1: spec.duration, y0: Math.min(lo - pad, 0), y1: Math.max(hi + pad, 0), h: H, m: { l: 44, r: 12, t: 8, b: 22 } };
  return (
    <>
      <svg className="lv-svg lv-sim-plot" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Graph of the numbers over time">
        <Axes f={f} xLabel="t" />
        {hist.s.map((series, i) => (
          <path key={i} className="lv-curve" style={{ stroke: COLORS[i % COLORS.length] }} d={series.map((v, k) => `${k ? "L" : "M"}${X(f, hist.t[k]).toFixed(1)},${Y(f, v).toFixed(1)}`).join("")} />
        ))}
        <line className="lv-tangent" x1={X(f, now)} x2={X(f, now)} y1={f.m.t} y2={H - f.m.b} />
      </svg>
      <Legend items={spec.plot.map((p, i) => ({ label: p.label, color: COLORS[i % COLORS.length] }))} />
    </>
  );
};

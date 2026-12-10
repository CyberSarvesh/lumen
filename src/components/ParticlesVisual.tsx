// Many particles on a canvas, with a live speed histogram and readouts.

import React, { useEffect, useRef, useState } from "react";
import { Particles, type ParticleSpec } from "../lib/particles";
import { PlayBar, prefersReducedMotion, useLoop } from "./simKit";
import { COLORS, fmt } from "./visualKit";

export const PALETTE: Record<string, string> = {
  blue: "#8fa4ff",
  orange: "#ff9a4d",
  teal: "#6fd3c1",
  violet: "#9d8bff",
  gold: "#ffbf7a",
  red: "#e5645a",
  green: "#6fcf8f",
  white: "#f1ebe1",
  gray: "#9a968f",
};
const colorOf = (c: string) => (/^#[0-9a-f]{3,8}$/i.test(c) ? c : PALETTE[c.toLowerCase()] ?? PALETTE.blue);
const BINS = 14;

export const ParticlesVisual: React.FC<{ spec: ParticleSpec }> = ({ spec }) => {
  const sim = useRef<Particles>(null as unknown as Particles);
  if (!sim.current) sim.current = new Particles(spec);
  const canvas = useRef<HTMLCanvasElement | null>(null);
  const trails = useRef<[number, number][][]>([]);
  const [running, setRunning] = useState(!prefersReducedMotion());
  const [speed, setSpeed] = useState(1);
  const [, setTick] = useState(0);
  const [vals, setVals] = useState<Record<string, number>>(() => Object.fromEntries(spec.sliders.map((s) => [s.name, s.value])));
  const [W, H] = spec.box;
  const px = 640;
  const ph = Math.round(Math.min(440, Math.max(160, (px * H) / W)));
  const maxSpeed = Math.max(...spec.groups.map((g) => g.speed), 0.5) * 3;

  const draw = () => {
    const c = canvas.current;
    if (!c) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    if (c.width !== px * dpr) (c.width = px * dpr), (c.height = ph * dpr);
    const g = c.getContext("2d")!;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, px, ph);
    const s = px / W;
    const p = sim.current;
    if (spec.central) {
      g.fillStyle = PALETTE.gold;
      g.shadowColor = PALETTE.gold;
      g.shadowBlur = 18;
      g.beginPath();
      g.arc(spec.central.x * s, ph - spec.central.y * s, Math.max(5, 0.35 * s), 0, 7);
      g.fill();
      g.shadowBlur = 0;
    }
    if (spec.trails) {
      const tr = trails.current;
      g.lineWidth = 1;
      for (let i = 0; i < Math.min(p.n, 40); i++) {
        const t = tr[i];
        if (!t || t.length < 2) continue;
        g.strokeStyle = colorOf(spec.groups[p.g[i]].color) + "55";
        g.beginPath();
        t.forEach(([x, y], k) => (k ? g.lineTo(x * s, ph - y * s) : g.moveTo(x * s, ph - y * s)));
        g.stroke();
      }
    }
    for (let i = 0; i < p.n; i++) {
      g.fillStyle = colorOf(spec.groups[p.g[i]].color);
      g.beginPath();
      g.arc(p.x[i] * s, ph - p.y[i] * s, Math.max(1.5, p.r[i] * s), 0, 7);
      g.fill();
    }
  };

  const frame = (dt: number) => {
    const p = sim.current;
    p.advance(dt * speed * spec.rate);
    if (spec.trails) {
      for (let i = 0; i < Math.min(p.n, 40); i++) {
        const t = (trails.current[i] ??= []);
        t.push([p.x[i], p.y[i]]);
        if (t.length > 90) t.shift();
      }
    }
    draw();
    setTick((v) => v + 1);
  };
  useLoop(running, frame);
  useEffect(() => draw());

  const reset = () => {
    sim.current.gravity = spec.gravity;
    sim.current.drag = spec.drag;
    sim.current.pull = spec.pull;
    const start = Object.fromEntries(spec.sliders.map((s) => [s.name, s.value]));
    setVals(start);
    sim.current.reset();
    trails.current = [];
    setTick((v) => v + 1);
  };
  const change = (name: string, v: number) => {
    setVals((o) => ({ ...o, [name]: v }));
    const p = sim.current;
    if (name === "temperature") p.setTemperature(v);
    else if (name === "gravity") p.gravity = v;
    else if (name === "drag") p.drag = v;
    else if (name === "pull") p.pull = v;
  };

  const p = sim.current;
  const hist = spec.histogram ? p.speedHistogram(BINS, maxSpeed) : [];
  const top = Math.max(1, ...hist);

  return (
    <>
      <canvas ref={canvas} className="lv-world-canvas" style={{ width: "100%", aspectRatio: `${px} / ${ph}` }} role="img" aria-label={`${p.n} particles moving in a box`} />
      {spec.histogram && (
        <svg className="lv-svg lv-sim-plot" viewBox="0 0 640 110" role="img" aria-label="How fast the particles are going">
          {hist.map((h, i) => (
            <rect key={i} className="lv-bar" x={30 + i * (590 / BINS)} y={90 - (h / top) * 78} width={590 / BINS - 3} height={(h / top) * 78} style={{ fill: COLORS[0] }} />
          ))}
          <line className="lv-axis" x1={28} x2={622} y1={90} y2={90} />
          <text className="lv-tick" x={30} y={104}>0</text>
          <text className="lv-tick" x={620} y={104} textAnchor="end">{fmt(maxSpeed)}</text>
          <text className="lv-axis-label" x={330} y={104} textAnchor="middle">speed</text>
        </svg>
      )}
      <PlayBar running={running} onToggle={() => setRunning(!running)} onReset={() => (reset(), setRunning(false))} speed={speed} onSpeed={setSpeed} status={`t = ${p.t.toFixed(1)}`} />
      <div className="lv-readout" aria-live="off">
        <span>
          mean speed = <b>{fmt(p.meanSpeed())}</b> ·{" "}
        </span>
        <span>
          energy = <b>{fmt(p.kinetic())}</b>
        </span>
        {spec.walls && (
          <span>
            {" "}
            · pressure = <b>{fmt(p.pressure)}</b>
          </span>
        )}
      </div>
      {spec.sliders.length > 0 && (
        <div className="lv-controls">
          {spec.sliders.map((s) => (
            <label key={s.name} className="lv-slider">
              <span>
                {s.label} = <b>{fmt(vals[s.name])}</b>
              </span>
              <input type="range" min={s.min} max={s.max} step={s.step} value={vals[s.name]} onChange={(e) => change(s.name, Number(e.target.value))} aria-label={s.label} />
            </label>
          ))}
        </div>
      )}
    </>
  );
};

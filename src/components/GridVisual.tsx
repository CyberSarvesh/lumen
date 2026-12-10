// A sheet of cells on a canvas. Click or drag to poke it.

import React, { useEffect, useRef, useState } from "react";
import { Grid, RULES, type GridSpec } from "../lib/grid";
import { PlayBar, prefersReducedMotion, useLoop } from "./simKit";
import { COLORS, Legend, fmt } from "./visualKit";

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const mix = (c1: number[], c2: number[], t: number) => [lerp(c1[0], c2[0], t), lerp(c1[1], c2[1], t), lerp(c1[2], c2[2], t)];
const BG = [22, 22, 26];

function colorFor(rule: GridSpec["rule"], v: number): number[] {
  switch (rule) {
    case "life":
      return v > 0 ? [143, 164, 255] : BG;
    case "heat": {
      const t = Math.max(0, Math.min(1, v));
      return t < 0.5 ? mix(BG, [255, 140, 60], t * 2) : mix([255, 140, 60], [255, 245, 215], (t - 0.5) * 2);
    }
    case "wave": {
      const t = Math.max(-1, Math.min(1, v * 1.4));
      return t >= 0 ? mix(BG, [255, 150, 70], t) : mix(BG, [110, 150, 255], -t);
    }
    case "fire":
      return v === 1 ? [63, 155, 98] : v === 2 ? [255, 160, 50] : [30, 24, 22];
    case "epidemic":
      return v === 0 ? [94, 123, 214] : v === 1 ? [255, 90, 70] : v === 2 ? [111, 211, 193] : BG;
  }
}

export const GridVisual: React.FC<{ spec: GridSpec }> = ({ spec }) => {
  const grid = useRef<Grid>(null as unknown as Grid);
  if (!grid.current) grid.current = new Grid(spec);
  const canvas = useRef<HTMLCanvasElement | null>(null);
  const hist = useRef<Record<string, number[]>>({});
  const acc = useRef(0);
  const painting = useRef(false);
  const [running, setRunning] = useState(!prefersReducedMotion());
  const [speed, setSpeed] = useState(1);
  const [, setTick] = useState(0);
  const [vals, setVals] = useState<Record<string, number>>(() => ({ ...grid.current.params }));
  const rule = RULES[spec.rule];

  const draw = () => {
    const c = canvas.current;
    if (!c) return;
    const g = grid.current;
    const ctx = c.getContext("2d")!;
    const img = ctx.createImageData(g.cols, g.rows);
    for (let i = 0; i < g.a.length; i++) {
      const col = colorFor(spec.rule, g.a[i]);
      img.data[i * 4] = col[0];
      img.data[i * 4 + 1] = col[1];
      img.data[i * 4 + 2] = col[2];
      img.data[i * 4 + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
  };
  const record = () => {
    const counts = grid.current.counts();
    for (const [k, v] of Object.entries(counts)) {
      const h = (hist.current[k] ??= []);
      h.push(v);
      if (h.length > 300) h.shift();
    }
  };

  useEffect(() => {
    record();
    draw();
    setTick((v) => v + 1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useLoop(running, (dt) => {
    acc.current += dt * spec.rate * speed;
    let n = 0;
    while (acc.current >= 1 && n < 12) {
      grid.current.step();
      acc.current -= 1;
      n++;
    }
    if (n) {
      record();
      draw();
      setTick((v) => v + 1);
    }
  });

  const reset = () => {
    grid.current.reset();
    hist.current = {};
    setVals({ ...grid.current.params });
    record();
    draw();
    setTick((v) => v + 1);
  };
  const poke = (e: React.PointerEvent) => {
    const c = canvas.current!;
    const r = c.getBoundingClientRect();
    const col = Math.floor(((e.clientX - r.left) / r.width) * grid.current.cols);
    const row = Math.floor(((e.clientY - r.top) / r.height) * grid.current.rows);
    grid.current.poke(col, row);
    draw();
  };

  const counts = grid.current.counts();
  const names = Object.keys(hist.current);
  const W = 640;
  const H = 90;

  return (
    <>
      <canvas
        ref={canvas}
        className="lv-world-canvas lv-grid-canvas"
        width={spec.cols}
        height={spec.rows}
        style={{ aspectRatio: `${spec.cols} / ${spec.rows}`, imageRendering: "pixelated" }}
        role="img"
        aria-label={`${rule.title}: a ${spec.cols} by ${spec.rows} sheet of cells. Click to poke it.`}
        onPointerDown={(e) => ((painting.current = true), (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId), poke(e))}
        onPointerMove={(e) => painting.current && poke(e)}
        onPointerUp={() => (painting.current = false)}
      />
      {names.length > 0 && (
        <>
          <svg className="lv-svg lv-sim-plot" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Totals over time">
            <line className="lv-axis" x1={30} x2={W - 8} y1={H - 14} y2={H - 14} />
            {names.map((k, i) => {
              const h = hist.current[k];
              const mx = Math.max(1e-9, ...h);
              return <path key={k} className="lv-curve" style={{ stroke: COLORS[i % COLORS.length] }} d={h.map((v, j) => `${j ? "L" : "M"}${(30 + (j / 299) * (W - 38)).toFixed(1)},${(H - 14 - (v / mx) * (H - 24)).toFixed(1)}`).join("")} />;
            })}
          </svg>
          <Legend items={names.map((k, i) => ({ label: `${k} ${fmt(counts[k] ?? 0)}`, color: COLORS[i % COLORS.length] }))} />
        </>
      )}
      <PlayBar running={running} onToggle={() => setRunning(!running)} onReset={() => (reset(), setRunning(false))} speed={speed} onSpeed={setSpeed} status={`step ${grid.current.t}`} />
      {Object.keys(rule.params).length > 0 && (
        <div className="lv-controls">
          {(spec.sliders.length ? spec.sliders : Object.entries(rule.params).map(([name, d]) => ({ name, min: d.min, max: d.max, value: d.value, step: (d.max - d.min) / 100, label: d.label }))).map((s) => (
            <label key={s.name} className="lv-slider">
              <span>
                {s.label} = <b>{fmt(vals[s.name] ?? s.value)}</b>
              </span>
              <input
                type="range"
                min={s.min}
                max={s.max}
                step={s.step}
                value={vals[s.name] ?? s.value}
                onChange={(e) => {
                  const v = Number(e.target.value);
                  grid.current.params[s.name] = v;
                  setVals((o) => ({ ...o, [s.name]: v }));
                }}
                aria-label={s.label}
              />
            </label>
          ))}
        </div>
      )}
      <p className="lv-note">Click or drag on the sheet to {spec.rule === "life" ? "bring cells to life" : spec.rule === "heat" ? "add heat" : spec.rule === "wave" ? "make ripples" : spec.rule === "fire" ? "light a tree" : "start a sickness"}.</p>
    </>
  );
};

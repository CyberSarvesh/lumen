// Random trials: bars (or a dart board) that fill in as the experiment runs,
// next to the exact answer.

import React, { useEffect, useRef, useState } from "react";
import { Trials, type TrialsSpec } from "../lib/trials";
import { PlayBar, prefersReducedMotion, useLoop } from "./simKit";
import { COLORS, W, fmt } from "./visualKit";

const H = 230;
const M = { l: 44, r: 14, t: 14, b: 30 };
const BINS = 24;

const normalPdf = (x: number, mu: number, s: number) => Math.exp(-((x - mu) ** 2) / (2 * s * s)) / (s * Math.sqrt(2 * Math.PI));

export const TrialsVisual: React.FC<{ spec: TrialsSpec }> = ({ spec }) => {
  const t = useRef<Trials>(null as unknown as Trials);
  if (!t.current) t.current = new Trials(spec);
  const hist = useRef<number[]>([]);
  const acc = useRef(0);
  const dartCanvas = useRef<HTMLCanvasElement | null>(null);
  const [running, setRunning] = useState(!prefersReducedMotion());
  const [speed, setSpeed] = useState(1);
  const [, setTick] = useState(0);
  const [vals, setVals] = useState<Record<string, number>>({ ...spec.values });
  const tr = t.current;
  const exp = spec.experiment;

  const estimate = () => {
    if (!tr.n) return null;
    if (exp === "birthday") return tr.matches / tr.n;
    if (exp === "monty") return tr.switchWins / tr.n;
    if (exp === "pi") return (4 * tr.inside) / tr.n;
    return null;
  };

  const drawDarts = () => {
    const c = dartCanvas.current;
    if (!c) return;
    const g = c.getContext("2d")!;
    const S = c.width;
    g.clearRect(0, 0, S, S);
    g.strokeStyle = "rgba(200,200,210,0.5)";
    g.lineWidth = 1.5;
    g.beginPath();
    g.arc(0, S, S, -Math.PI / 2, 0);
    g.stroke();
    for (const [x, y, inside] of tr.darts) {
      g.fillStyle = inside ? "#8fa4ff" : "#ff9a4d";
      g.fillRect(x * S - 1, S - y * S - 1, 2, 2);
    }
  };

  const after = () => {
    const e = estimate();
    if (e !== null && tr.n > 0 && (hist.current.length === 0 || tr.n >= (hist.current.length + 1) * Math.max(10, tr.n / 200))) hist.current.push(e);
    if (hist.current.length > 400) hist.current = hist.current.filter((_, i) => i % 2 === 0);
    if (exp === "pi") drawDarts();
    setTick((v) => v + 1);
  };
  useEffect(() => after(), []); // eslint-disable-line react-hooks/exhaustive-deps
  useLoop(running, (dt) => {
    acc.current += dt * spec.rate * speed * speed;
    const k = Math.floor(acc.current);
    if (k >= 1) {
      acc.current -= k;
      tr.run(Math.min(k, 5000));
      after();
    }
  });

  const reset = () => {
    tr.reset();
    hist.current = [];
    after();
  };

  // --- what to draw
  const theory = tr.theory();
  const plotW = W - M.l - M.r;
  const plotH = H - M.t - M.b;
  let bars: { x: number; h: number; label: string; expected?: number }[] = [];
  let curve: [number, number][] = [];
  let ymax = 1e-9;
  if (!tr.continuous && (exp === "coin" || exp === "dice" || exp === "walk") && theory?.kind === "pmf") {
    const keys = [...theory.p.keys()].sort((a, b) => a - b);
    bars = keys.map((k) => ({ x: k, h: tr.n ? (tr.tally.get(k) ?? 0) / tr.n : 0, label: String(k), expected: theory.p.get(k) }));
    ymax = Math.max(...bars.map((b) => Math.max(b.h, b.expected ?? 0)), 0.02);
  } else if (tr.continuous) {
    const hh = tr.histogram(BINS);
    const bw = (hh.hi - hh.lo) / BINS;
    const total = Math.max(1, tr.samples.length);
    bars = hh.counts.map((c, i) => ({ x: hh.lo + (i + 0.5) * bw, h: c / total / bw, label: fmt(hh.lo + (i + 0.5) * bw) }));
    ymax = Math.max(...bars.map((b) => b.h), 0.1);
    if (theory?.kind === "normal") {
      curve = Array.from({ length: 80 }, (_, i) => {
        const x = hh.lo + (i / 79) * (hh.hi - hh.lo);
        return [x, normalPdf(x, theory.mu, theory.sigma)] as [number, number];
      });
      ymax = Math.max(ymax, ...curve.map((c) => c[1]));
    }
  }
  const showHist = bars.length > 0;
  const n = bars.length;
  const bx = (i: number) => M.l + (i / n) * plotW;
  const by = (v: number) => M.t + plotH - (v / (ymax * 1.08)) * plotH;
  const cx = (x: number) => (bars.length ? M.l + ((x - bars[0].x) / (bars[n - 1].x - bars[0].x || 1)) * (plotW - plotW / n) + plotW / n / 2 : 0);

  const est = estimate();
  const target = theory?.kind === "value" ? theory.value : exp === "monty" ? 2 / 3 : null;
  const showRate = exp === "birthday" || exp === "monty" || exp === "pi";
  const rateMax = exp === "pi" ? 4 : 1;

  const sd = tr.std();
  return (
    <>
      {showHist && (
        <svg className="lv-svg" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Results of ${tr.n} trials`}>
          <line className="lv-axis" x1={M.l} x2={W - M.r} y1={M.t + plotH} y2={M.t + plotH} />
          {[0, 0.5, 1].map((f) => (
            <g key={f}>
              <line className="lv-grid" x1={M.l} x2={W - M.r} y1={by(ymax * f)} y2={by(ymax * f)} />
              <text className="lv-tick" x={M.l - 6} y={by(ymax * f) + 3.5} textAnchor="end">
                {fmt(ymax * f)}
              </text>
            </g>
          ))}
          {bars.map((b, i) => (
            <rect key={i} className="lv-bar" x={bx(i) + 1} y={by(b.h)} width={Math.max(1, plotW / n - 2)} height={M.t + plotH - by(b.h)} style={{ fill: COLORS[0] }} />
          ))}
          {bars.map((b, i) => b.expected !== undefined && <circle key={`e${i}`} cx={bx(i) + plotW / n / 2} cy={by(b.expected)} r={3} style={{ fill: COLORS[1] }} />)}
          {curve.length > 0 && <path className="lv-curve" style={{ stroke: COLORS[1] }} d={curve.map(([x, y], i) => `${i ? "L" : "M"}${(cx(x) + 0).toFixed(1)},${by(y).toFixed(1)}`).join("")} />}
          {bars.map((b, i) => (n <= 14 || i % Math.ceil(n / 12) === 0) && (
            <text key={`l${i}`} className="lv-tick" x={bx(i) + plotW / n / 2} y={H - 12} textAnchor="middle">
              {b.label}
            </text>
          ))}
        </svg>
      )}
      {exp === "pi" && (
        <canvas ref={dartCanvas} width={280} height={280} className="lv-world-canvas" style={{ width: 280, maxWidth: "60%", display: "block", margin: "0 auto" }} role="img" aria-label="Darts thrown at a square with a quarter circle" />
      )}
      {showRate && (
        <svg className="lv-svg lv-sim-plot" viewBox={`0 0 ${W} 130`} role="img" aria-label="The running estimate over time">
          <line className="lv-axis" x1={M.l} x2={W - M.r} y1={110} y2={110} />
          {target !== null && (
            <>
              <line className="lv-tangent" x1={M.l} x2={W - M.r} y1={110 - (target / rateMax) * 96} y2={110 - (target / rateMax) * 96} />
              <text className="lv-tick" x={W - M.r} y={110 - (target / rateMax) * 96 - 4} textAnchor="end">
                exact {fmt(target)}
              </text>
            </>
          )}
          <path className="lv-curve" style={{ stroke: COLORS[0] }} d={hist.current.map((v, i) => `${i ? "L" : "M"}${(M.l + (i / Math.max(1, hist.current.length - 1)) * plotW).toFixed(1)},${(110 - (v / rateMax) * 96).toFixed(1)}`).join("")} />
        </svg>
      )}
      <PlayBar running={running} onToggle={() => setRunning(!running)} onReset={() => (reset(), setRunning(false))} speed={speed} speeds={[1, 2, 4, 8, 16]} onSpeed={setSpeed} speedLabel="Faster" status={`${tr.n.toLocaleString()} trials`}>
        <button type="button" className="btn lv-sim-btn" onClick={() => (tr.run(1000), after())}>
          +1000
        </button>
      </PlayBar>
      <div className="lv-readout" aria-live="off">
        {tr.continuous || exp === "coin" || exp === "dice" || exp === "walk" ? (
          <span>
            average = <b>{fmt(tr.mean())}</b> · spread = <b>{fmt(sd)}</b>
          </span>
        ) : null}
        {exp === "birthday" && <span>shared birthday in <b>{fmt((est ?? 0) * 100)}%</b> of {tr.n} groups (exact {fmt((theory as { value: number }).value * 100)}%)</span>}
        {exp === "monty" && (
          <span>
            stay wins <b>{fmt(tr.n ? (tr.stayWins / tr.n) * 100 : 0)}%</b> · switch wins <b>{fmt(tr.n ? (tr.switchWins / tr.n) * 100 : 0)}%</b>
          </span>
        )}
        {exp === "pi" && (
          <span>
            π ≈ <b>{est === null ? "—" : est.toFixed(4)}</b>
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
              <input
                type="range"
                min={s.min}
                max={s.max}
                step={s.step}
                value={vals[s.name]}
                onChange={(e) => {
                  const v = Number(e.target.value);
                  setVals((o) => ({ ...o, [s.name]: v }));
                  tr.setValue(s.name, v);
                  hist.current = [];
                  after();
                }}
                aria-label={s.label}
              />
            </label>
          ))}
        </div>
      )}
    </>
  );
};

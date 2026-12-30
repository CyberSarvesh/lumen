// The square the dots lie in. Behind them, what the network would say of a dot
// anywhere: warmer or cooler the surer it is, with a line where it can't decide.
import React, { useEffect, useRef, useState } from "react";
import { useThemeVersion } from "../../themeVersion";
import { guess, type Dot, type Net } from "../model";

const CELLS = 48;
const S = 100; // the square runs from -S to S
const HIT = 0.07;

const mark = (d: Dot, r: number) =>
  d.kind ? <circle cx={d.x * S} cy={-d.y * S} r={r} /> : <rect x={d.x * S - r * 0.88} y={-d.y * S - r * 0.88} width={r * 1.76} height={r * 1.76} rx={r * 0.25} />;

/** Where the guess crosses one half, cell by cell (marching squares, joined up as short lines). */
function edge(at: number[][]): string {
  const out: string[] = [];
  const step = (2 * S) / CELLS;
  const p = (i: number, j: number) => [-S + i * step, S - j * step];
  for (let j = 0; j < CELLS; j++)
    for (let i = 0; i < CELLS; i++) {
      const c = [at[j][i], at[j][i + 1], at[j + 1][i + 1], at[j + 1][i]].map((v) => v - 0.5);
      const k = [p(i, j), p(i + 1, j), p(i + 1, j + 1), p(i, j + 1)];
      const cuts: string[] = [];
      for (let e = 0; e < 4; e++) {
        const f = (e + 1) % 4;
        if (c[e] < 0 === c[f] < 0) continue;
        const t = c[e] / (c[e] - c[f]);
        cuts.push(`${(k[e][0] + (k[f][0] - k[e][0]) * t).toFixed(1)} ${(k[e][1] + (k[f][1] - k[e][1]) * t).toFixed(1)}`);
      }
      for (let e = 0; e + 1 < cuts.length; e += 2) out.push(`M${cuts[e]}L${cuts[e + 1]}`);
    }
  return out.join("");
}

export const Field: React.FC<{
  net: Net;
  dots: Dot[];
  /** Drawn as outlines. */
  others: Dot[];
  label: string;
  onPut: (x: number, y: number) => void;
  onTake: (index: number) => void;
}> = ({ net, dots, others, label, onPut, onTake }) => {
  const canvas = useRef<HTMLCanvasElement>(null);
  const theme = useThemeVersion();
  /** Moved with the arrow keys; shown only while the keyboard is in use here. */
  const [aim, setAim] = useState<{ x: number; y: number } | null>(null);
  const at = Array.from({ length: CELLS + 1 }, (_, j) => Array.from({ length: CELLS + 1 }, (_, i) => guess(net, (2 * i) / CELLS - 1, (2 * j) / CELLS - 1)));

  useEffect(() => {
    const c = canvas.current;
    const g = c?.getContext("2d");
    if (!c || !g) return;
    const css = getComputedStyle(c);
    const [warm, cool] = [css.getPropertyValue("--k2500").trim(), css.getPropertyValue("--canvas-height").trim()];
    g.clearRect(0, 0, CELLS, CELLS);
    for (let j = 0; j < CELLS; j++)
      for (let i = 0; i < CELLS; i++) {
        const p = guess(net, (2 * i + 1) / CELLS - 1, 1 - (2 * j + 1) / CELLS);
        g.globalAlpha = Math.abs(p - 0.5) * 0.72;
        g.fillStyle = p >= 0.5 ? warm : cool;
        g.fillRect(i, j, 1, 1);
      }
  }, [net, theme]);

  const use = (x: number, y: number) => {
    const near = dots.findIndex((d) => Math.hypot(d.x - x, d.y - y) < HIT);
    if (near >= 0) onTake(near);
    else onPut(x, y);
  };

  return (
    <div className="tn-field">
      <canvas ref={canvas} width={CELLS} height={CELLS} aria-hidden="true" />
      <svg
        viewBox={`${-S} ${-S} ${2 * S} ${2 * S}`}
        role="application"
        tabIndex={0}
        aria-label={`${label} Use the arrow keys to aim, and Enter to put a dot down or take one away.`}
        onClick={(e) => {
          const r = e.currentTarget.getBoundingClientRect();
          setAim(null);
          use(((e.clientX - r.left) / r.width) * 2 - 1, 1 - ((e.clientY - r.top) / r.height) * 2);
        }}
        onBlur={() => setAim(null)}
        onKeyDown={(e) => {
          const by = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[e.key];
          const from = aim ?? { x: 0, y: 0 };
          const keep = (v: number) => Math.max(-0.95, Math.min(0.95, v));
          if (by) setAim({ x: keep(from.x + by[0] * 0.05), y: keep(from.y + by[1] * 0.05) });
          else if (e.key === "Enter" || e.key === " ") aim ? use(aim.x, aim.y) : setAim(from);
          else return;
          e.preventDefault();
        }}
      >
        <path className="tn-edge" d={edge(at)} />
        {others.map((d, i) => (
          <g key={`o${i}`} className={`tn-new ${d.kind ? "is-warm" : "is-cool"}`}>
            {mark(d, 2.1)}
          </g>
        ))}
        {dots.map((d, i) => (
          <g key={i} className={`tn-dot ${d.kind ? "is-warm" : "is-cool"}${(guess(net, d.x, d.y) >= 0.5 ? 1 : 0) !== d.kind && net.passes > 0 ? " is-wrong" : ""}`}>
            {mark(d, 4.2)}
          </g>
        ))}
        {aim && <path className="tn-aim" d={`M${aim.x * S - 8} ${-aim.y * S}h16M${aim.x * S} ${-aim.y * S - 8}v16`} />}
      </svg>
    </div>
  );
};

// The flight, with equal scales on both axes so angles look true, and two
// graphs against time. Plain SVG, coloured by the theme.

import React from "react";
import { at, flight, type Shot, type State } from "../model";

const W = 640;
const H = 300;
const PAD = 34;
const STEPS = 80;

const round = (v: number) => Math.round(v * 100) / 100;
const line = (pts: [number, number][]) => pts.map(([x, y], i) => `${i ? "L" : "M"}${round(x)} ${round(y)}`).join(" ");
const samples = (shot: Shot) => {
  const T = flight(shot).time;
  return Array.from({ length: STEPS + 1 }, (_, i) => {
    const t = (T * i) / STEPS;
    return { t, ...at(shot, t) };
  });
};

export const Scene: React.FC<{ state: State }> = ({ state }) => {
  const { shot, ghost, t } = state;
  const shots = ghost ? [shot, ghost] : [shot];
  const maxX = Math.max(1, ...shots.map((s) => flight(s).range));
  const maxY = Math.max(1, ...shots.map((s) => flight(s).peak));
  const k = Math.min((W - 2 * PAD) / maxX, (H - 2 * PAD) / maxY);
  const px = (x: number) => PAD + x * k;
  const py = (y: number) => H - PAD - y * k;
  const path = (s: Shot) => line(samples(s).map((p) => [px(p.x), py(p.y)]));

  const now = at(shot, t);
  const f = flight(shot);
  // Velocity arrows: 40 m/s is 90 px long, whatever the zoom.
  const v = 90 / 40;
  const [bx, by] = [px(now.x), py(now.y)];
  const arrow = (dx: number, dy: number, cls: string) =>
    Math.hypot(dx, dy) > 3 ? <line className={cls} x1={bx} y1={by} x2={bx + dx} y2={by + dy} markerEnd="url(#mx-head)" /> : null;

  return (
    <svg className="mx-scene" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Path of a ball launched at ${shot.speed} metres per second, ${shot.angle} degrees`}>
      <defs>
        <marker id="mx-head" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse">
          <path d="M0 0 L10 5 L0 10 z" fill="context-stroke" />
        </marker>
      </defs>
      <line className="mx-ground" x1={0} y1={py(0)} x2={W} y2={py(0)} />
      {shot.height > 0 && <rect className="mx-cliff" x={0} y={py(shot.height)} width={PAD} height={py(0) - py(shot.height)} />}
      {ghost && <path className="mx-ghost" d={path(ghost)} />}
      <path className="mx-path" d={path(shot)} />
      <text className="mx-text" x={px(f.range)} y={py(0) + 18} textAnchor="middle">
        {f.range.toFixed(1)} m
      </text>
      <text className="mx-text" x={px(at(shot, f.tPeak).x)} y={py(f.peak) - 10} textAnchor="middle">
        {f.peak.toFixed(1)} m high
      </text>
      {arrow(now.vx * v, 0, "mx-vx")}
      {arrow(0, -now.vy * v, "mx-vy")}
      {arrow(now.vx * v, -now.vy * v, "mx-v")}
      <circle className="mx-ball" cx={bx} cy={by} r={7} />
    </svg>
  );
};

const GW = 320;
const GH = 130;

/** One quantity against time, with a dot at the present moment. */
export const Graph: React.FC<{ state: State; of: "y" | "vy"; label: string }> = ({ state, of, label }) => {
  const data = samples(state.shot);
  const ghost = state.ghost ? samples(state.ghost) : null;
  const all = [...data, ...(ghost ?? [])];
  const T = Math.max(0.1, ...all.map((p) => p.t));
  const hi = Math.max(1, ...all.map((p) => p[of]));
  const lo = Math.min(0, ...all.map((p) => p[of]));
  const px = (t: number) => 8 + (t / T) * (GW - 16);
  const py = (v: number) => GH - 8 - ((v - lo) / (hi - lo)) * (GH - 30);
  const path = (d: typeof data) => line(d.map((p) => [px(p.t), py(p[of])]));
  const now = at(state.shot, state.t);
  const time = Math.min(state.t, flight(state.shot).time);
  return (
    <svg className="mx-graph" viewBox={`0 0 ${GW} ${GH}`} role="img" aria-label={`${label} against time`}>
      <line className="mx-ground" x1={8} y1={py(0)} x2={GW - 8} y2={py(0)} />
      {ghost && <path className="mx-ghost" d={path(ghost)} />}
      <path className={of === "y" ? "mx-path" : "mx-vy"} d={path(data)} />
      <circle className="mx-ball" cx={px(time)} cy={py(now[of])} r={4.5} />
      <text className="mx-text" x={8} y={14}>
        {label}
      </text>
    </svg>
  );
};

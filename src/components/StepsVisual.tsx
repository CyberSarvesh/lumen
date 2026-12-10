// One step at a time: bars (sorting, searching) or a network (graph search),
// a note for every step, and step / play / scrub controls.

import React, { useEffect, useMemo, useRef, useState } from "react";
import { ChevronsLeft, ChevronsRight, ChevronLeft, ChevronRight, Pause, Play } from "lucide-react";
import type { Mark, NodeState, StepsSpec } from "../lib/steps";
import { prefersReducedMotion, useLoop } from "./simKit";
import { COLORS, W } from "./visualKit";

const MARK_COLOR: Record<Mark | "none", string> = {
  none: COLORS[0],
  compare: "#ff9a4d",
  swap: "#e5645a",
  pivot: "#9d8bff",
  done: "#6fd3c1",
  found: "#ffd166",
  range: "#5d73c9",
  write: "#ffbf7a",
};
const NODE_FILL: Record<NodeState | "none", string> = {
  none: "var(--surface-raised)",
  current: "#ff9a4d",
  visited: "#6fd3c1",
  frontier: "#ffd166",
  path: "#6fcf8f",
  goal: "#9d8bff",
};

export const StepsVisual: React.FC<{ spec: StepsSpec }> = ({ spec }) => {
  const [i, setI] = useState(0);
  const [running, setRunning] = useState(!prefersReducedMotion());
  const [speed, setSpeed] = useState(1);
  const acc = useRef(0);
  const last = spec.frames.length - 1;
  const f = spec.frames[Math.min(i, last)];

  useLoop(running, (dt) => {
    acc.current += dt * speed * 1.5;
    if (acc.current >= 1) {
      acc.current = 0;
      setI((v) => Math.min(last, v + 1));
    }
  });
  useEffect(() => {
    if (running && i >= last) setRunning(false);
  }, [running, i, last]);

  const bars = useMemo(() => {
    if (spec.mode !== "bars") return null;
    const all = spec.frames.flatMap((fr) => fr.values ?? []);
    return { max: Math.max(1, ...all), min: Math.min(0, ...all) };
  }, [spec]);

  const g = spec.graph;
  const H = spec.mode === "bars" ? 230 : 300;
  const pos = useMemo(() => {
    if (!g) return {} as Record<string, [number, number]>;
    const n = g.nodes.length;
    const R = Math.min(W * 0.32, 125);
    return Object.fromEntries(g.nodes.map((id, k) => [id, [W / 2 + R * 1.3 * Math.cos((2 * Math.PI * k) / n - Math.PI / 2), 150 + R * Math.sin((2 * Math.PI * k) / n - Math.PI / 2)] as [number, number]]));
  }, [g]);

  const go = (v: number) => {
    setRunning(false);
    setI(Math.max(0, Math.min(last, v)));
  };

  return (
    <>
      <svg className="lv-svg" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={f.note}>
        {spec.mode === "bars" && bars && f.values && (() => {
          const n = f.values.length;
          const slot = (W - 40) / n;
          const base = H - 28;
          const scale = (base - 24) / (bars.max - bars.min || 1);
          return (
            <>
              <line className="lv-axis" x1={20} x2={W - 20} y1={base - (0 - bars.min) * scale} y2={base - (0 - bars.min) * scale} />
              {f.values.map((v, k) => {
                const mark = f.marks?.[k];
                const h = Math.max(2, Math.abs(v) * scale);
                const y = v >= 0 ? base - (0 - bars.min) * scale - h : base - (0 - bars.min) * scale;
                return (
                  <g key={k}>
                    <rect className="lv-bar lv-step-bar" x={20 + k * slot + 2} y={y} width={Math.max(2, slot - 4)} height={h} rx={3} style={{ fill: MARK_COLOR[mark ?? "none"] }} />
                    {n <= 24 && (
                      <text className="lv-tick" x={20 + k * slot + slot / 2} y={v >= 0 ? y - 4 : y + h + 12} textAnchor="middle">
                        {v}
                      </text>
                    )}
                    {n <= 24 && (
                      <text className="lv-tick" x={20 + k * slot + slot / 2} y={H - 8} textAnchor="middle" style={{ opacity: 0.55 }}>
                        {k + 1}
                      </text>
                    )}
                  </g>
                );
              })}
            </>
          );
        })()}
        {spec.mode === "graph" && g && (
          <>
            {g.edges.map((e, k) => {
              const a = pos[e.a];
              const b = pos[e.b];
              if (!a || !b) return null;
              const st = f.edges?.[`${e.a}>${e.b}`] ?? f.edges?.[`${e.b}>${e.a}`];
              const dx = b[0] - a[0];
              const dy = b[1] - a[1];
              const len = Math.hypot(dx, dy) || 1;
              const x2 = b[0] - (dx / len) * (g.directed ? 22 : 0);
              const y2 = b[1] - (dy / len) * (g.directed ? 22 : 0);
              return (
                <g key={k}>
                  <line className={`lv-step-edge ${st ? `is-${st}` : ""}`} x1={a[0]} y1={a[1]} x2={x2} y2={y2} markerEnd={g.directed ? "url(#lvstep-arrow)" : undefined} />
                  {e.w !== null && (
                    <text className="lv-edge-label" x={(a[0] + b[0]) / 2} y={(a[1] + b[1]) / 2 - 5} textAnchor="middle">
                      {e.w}
                    </text>
                  )}
                </g>
              );
            })}
            <defs>
              <marker id="lvstep-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
                <path d="M0,0 L10,5 L0,10 z" fill="var(--text-faint)" />
              </marker>
            </defs>
            {g.nodes.map((id) => {
              const [x, y] = pos[id];
              const st = f.nodes?.[id];
              return (
                <g key={id} className="lv-step-node">
                  <circle cx={x} cy={y} r={19} style={{ fill: NODE_FILL[st ?? "none"], stroke: st === "goal" || st === "frontier" ? NODE_FILL[st] : "var(--line-strong)" }} className={st === "goal" ? "is-goal" : undefined} />
                  <text x={x} y={y + 4} textAnchor="middle" style={{ fill: st ? "#1b1206" : "var(--text)" }}>
                    {id}
                  </text>
                  {f.labels?.[id] !== undefined && (
                    <text className="lv-step-dist" x={x} y={y + 34} textAnchor="middle">
                      {f.labels[id]}
                    </text>
                  )}
                </g>
              );
            })}
          </>
        )}
      </svg>
      <p className="lv-step-note" aria-live="polite">
        {f.note}
      </p>
      <div className="lv-sim-bar">
        <button type="button" className="btn lv-sim-btn" onClick={() => go(0)} aria-label="First step" disabled={i === 0}>
          <ChevronsLeft size={14} />
        </button>
        <button type="button" className="btn lv-sim-btn" onClick={() => go(i - 1)} aria-label="Back one step" disabled={i === 0}>
          <ChevronLeft size={14} />
        </button>
        <button type="button" className="btn lv-sim-btn" onClick={() => (i >= last ? (setI(0), setRunning(true)) : setRunning(!running))} aria-label={running ? "Pause" : "Play"}>
          {running ? <Pause size={14} /> : <Play size={14} />} {running ? "Pause" : i >= last ? "Replay" : "Play"}
        </button>
        <button type="button" className="btn lv-sim-btn" onClick={() => go(i + 1)} aria-label="Forward one step" disabled={i >= last}>
          <ChevronRight size={14} />
        </button>
        <button type="button" className="btn lv-sim-btn" onClick={() => go(last)} aria-label="Last step" disabled={i >= last}>
          <ChevronsRight size={14} />
        </button>
        <label className="lv-sim-speed">
          Speed
          <select value={speed} onChange={(e) => setSpeed(Number(e.target.value))}>
            {[0.5, 1, 2, 4].map((v) => (
              <option key={v} value={v}>
                {v}×
              </option>
            ))}
          </select>
        </label>
        <span className="lv-sim-time">
          step {Math.min(i, last) + 1} of {last + 1}
        </span>
      </div>
      <input className="lv-step-scrub" type="range" min={0} max={last} value={Math.min(i, last)} onChange={(e) => go(Number(e.target.value))} aria-label="Step" />
    </>
  );
};

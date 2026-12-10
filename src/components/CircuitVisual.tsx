// A circuit drawn as a schematic: parts as symbols, charge moving along the
// wires, bulbs that glow, switches you click, capacitors that charge.

import React, { useMemo, useRef, useState } from "react";
import { Circuit, unitOf, type CircuitSpec, type Part, type Solution } from "../lib/circuit";
import { PlayBar, prefersReducedMotion, useLoop } from "./simKit";
import { COLORS, W, fmt, Range } from "./visualKit";

const SYM = 23; // half the length of a symbol along its wire

const si = (v: number, unit: string) => {
  const a = Math.abs(v);
  // A charged capacitor's current decays forever; past a micro-unit, call it 0.
  if (a < 1e-6) return `0 ${unit}`;
  if (a >= 1e6) return `${+(v / 1e6).toPrecision(3)} M${unit}`;
  if (a >= 1e3) return `${+(v / 1e3).toPrecision(3)} k${unit}`;
  if (a >= 1) return `${+v.toPrecision(3)} ${unit}`;
  if (a >= 1e-3) return `${+(v * 1e3).toPrecision(3)} m${unit}`;
  return `${+(v * 1e6).toPrecision(3)} µ${unit}`;
};

export const CircuitVisual: React.FC<{ spec: CircuitSpec }> = ({ spec }) => {
  const circuit = useRef<Circuit>(null as unknown as Circuit);
  if (!circuit.current) circuit.current = new Circuit(spec);
  const phase = useRef<Record<string, number>>({});
  const hist = useRef<number[]>([]);
  const reduced = useMemo(() => prefersReducedMotion(), []);
  const [running, setRunning] = useState(!reduced);
  const [, setTick] = useState(0);
  const [vals, setVals] = useState<Record<string, number>>(() => ({ ...circuit.current.params }));
  const cap = spec.parts.find((p) => p.kind === "capacitor");

  const { sol, error } = useMemo((): { sol: Solution | null; error: string } => {
    try {
      return { sol: circuit.current.solve(), error: "" };
    } catch (e) {
      return { sol: null, error: (e as Error).message };
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [vals, circuit.current.t, JSON.stringify(circuit.current.closed)]);

  // where every junction sits on the page
  const layout = useMemo(() => {
    const n = spec.nodes.length;
    const raw: Record<string, [number, number]> = spec.pos ?? Object.fromEntries(spec.nodes.map((id, k) => [id, [Math.cos((2 * Math.PI * k) / n - Math.PI / 2) * 3, Math.sin((2 * Math.PI * k) / n - Math.PI / 2) * 2] as [number, number]]));
    const xs = Object.values(raw).map((p) => p[0]);
    const ys = Object.values(raw).map((p) => p[1]);
    const x0 = Math.min(...xs);
    const x1 = Math.max(...xs);
    const y0 = Math.min(...ys);
    const y1 = Math.max(...ys);
    const w = x1 - x0 || 1;
    const h = y1 - y0 || 1;
    const m = 70;
    const s = Math.min((W - 2 * m) / w, 300 / h);
    const H = Math.max(190, Math.round(h * s + 2 * 54));
    const out: Record<string, [number, number]> = {};
    for (const [id, p] of Object.entries(raw)) out[id] = [W / 2 + (p[0] - (x0 + x1) / 2) * s, H / 2 - (p[1] - (y0 + y1) / 2) * s];
    return { pos: out, H, cx: W / 2, cy: H / 2 };
  }, [spec]);

  const maxI = sol ? Math.max(1e-12, ...Object.values(sol.parts).map((p) => Math.abs(p.i))) : 1;

  useLoop(true, (dt) => {
    const c = circuit.current;
    if (running && c.hasCapacitor()) {
      let span = dt * spec.rate;
      let guard = 0;
      while (span > 1e-12 && guard++ < 400) {
        const h = Math.min(span, spec.dt);
        try {
          c.step(h);
        } catch {
          break;
        }
        span -= h;
      }
      if (cap) hist.current.push(c.capV[cap.id]);
      if (hist.current.length > 400) hist.current = hist.current.filter((_, i) => i % 2 === 0);
    }
    if (sol && !reduced) {
      for (const p of spec.parts) {
        const r = sol.parts[p.id];
        const dir = (p.kind === "battery" ? -1 : 1) * Math.sign(r.i);
        phase.current[p.id] = (phase.current[p.id] ?? 0) + dir * (14 + 70 * (Math.abs(r.i) / maxI)) * dt * (Math.abs(r.i) > 1e-7 ? 1 : 0);
      }
    }
    setTick((v) => v + 1);
  });

  const toggle = (p: Part) => {
    circuit.current.closed[p.id] = !circuit.current.closed[p.id];
    setTick((v) => v + 1);
    setVals({ ...circuit.current.params });
  };
  const reset = () => {
    circuit.current.reset();
    hist.current = [];
    phase.current = {};
    setVals({ ...circuit.current.params });
  };

  const c = circuit.current;
  const maxBattery = Math.max(1, ...spec.parts.filter((p) => p.kind === "battery").map((p) => Math.abs(p.value?.(c.params) ?? 0)));

  return (
    <>
      <svg className="lv-svg" viewBox={`0 0 ${W} ${layout.H}`} role="img" aria-label={`Circuit with ${spec.parts.map((p) => p.id).join(", ")}`}>
        {error && (
          <text className="lv-note" x={W / 2} y={layout.H / 2} textAnchor="middle">
            {error}
          </text>
        )}
        {spec.parts.map((p, pi) => {
          const A = layout.pos[p.a];
          const B = layout.pos[p.b];
          const dx = B[0] - A[0];
          const dy = B[1] - A[1];
          const len = Math.hypot(dx, dy) || 1;
          const ux = dx / len;
          const uy = dy / len;
          const mx = (A[0] + B[0]) / 2;
          const my = (A[1] + B[1]) / 2;
          const deg = (Math.atan2(dy, dx) * 180) / Math.PI;
          const r = sol?.parts[p.id];
          const live = r && Math.abs(r.i) > 1e-7;
          const color = COLORS[pi % COLORS.length];
          // charge dots along the wire
          const dots: React.ReactNode[] = [];
          if (live && !reduced) {
            const gap = 20;
            const off = (((phase.current[p.id] ?? 0) % gap) + gap) % gap;
            for (let s = off; s < len; s += gap) dots.push(<circle key={s} className="lv-charge-dot" cx={A[0] + ux * s} cy={A[1] + uy * s} r={2.2} />);
          } else if (live) {
            const sign = (p.kind === "battery" ? -1 : 1) * Math.sign(r!.i);
            const ax = A[0] + dx * (sign > 0 ? 0.3 : 0.7);
            const ay = A[1] + dy * (sign > 0 ? 0.3 : 0.7);
            dots.push(<path key="arrow" className="lv-charge-arrow" d={`M${ax - ux * 5 * sign - uy * 4},${ay - uy * 5 * sign + ux * 4} L${ax + ux * 5 * sign},${ay + uy * 5 * sign} L${ax - ux * 5 * sign + uy * 4},${ay - uy * 5 * sign - ux * 4}`} />);
          }
          if (p.kind === "wire")
            return (
              <g key={p.id}>
                <line className="lv-wire" x1={A[0]} y1={A[1]} x2={B[0]} y2={B[1]} />
                {dots}
              </g>
            );
          let nx = -uy;
          let ny = ux;
          if ((mx - layout.cx) * nx + (my - layout.cy) * ny < 0) (nx = -nx), (ny = -ny);
          const side = Math.abs(nx) > 0.5;
          const lx = mx + nx * (side ? 30 : 28);
          const ly = my + ny * (side ? 6 : 28);
          const anchor = side ? (nx > 0 ? "start" : "end") : "middle";
          const value = p.value?.(c.params);
          return (
            <g key={p.id}>
              <line className="lv-wire" x1={A[0]} y1={A[1]} x2={mx - ux * SYM} y2={my - uy * SYM} />
              <line className="lv-wire" x1={mx + ux * SYM} y1={my + uy * SYM} x2={B[0]} y2={B[1]} />
              {dots}
              <g transform={`translate(${mx},${my}) rotate(${deg})`}>
                {p.kind === "resistor" && <path className="lv-part" d="M-23,0 L-17,0 L-13,-7 L-5,7 L3,-7 L11,7 L15,0 L23,0" style={{ stroke: color }} />}
                {p.kind === "battery" && (
                  <g className="lv-part" style={{ stroke: color }}>
                    <line x1={-23} y1={0} x2={-4} y2={0} />
                    <line x1={-4} y1={-11} x2={-4} y2={11} />
                    <line x1={4} y1={-6} x2={4} y2={6} style={{ strokeWidth: 4 }} />
                    <line x1={4} y1={0} x2={23} y2={0} />
                    <text className="lv-part-sign" x={-12} y={-6} transform={`rotate(${-deg} -12 -6)`}>+</text>
                  </g>
                )}
                {p.kind === "bulb" && (
                  <g>
                    {r && r.glow > 0.02 && <circle className="lv-glow" r={14 + Math.min(1.25, r.glow) * 16} style={{ opacity: Math.min(0.9, r.glow * 0.8) }} />}
                    <circle className="lv-part lv-bulb" r={12} style={{ stroke: color, fill: r && r.glow > 0.02 ? `rgba(255,214,102,${Math.min(1, 0.25 + r.glow * 0.75)})` : "none" }} />
                    <path className="lv-part" d="M-8.5,-8.5 L8.5,8.5 M8.5,-8.5 L-8.5,8.5" style={{ stroke: color }} />
                    <line className="lv-part" x1={-23} y1={0} x2={-12} y2={0} style={{ stroke: color }} />
                    <line className="lv-part" x1={12} y1={0} x2={23} y2={0} style={{ stroke: color }} />
                  </g>
                )}
                {p.kind === "switch" && (
                  <g
                    className="lv-switch"
                    role="button"
                    tabIndex={0}
                    aria-label={`Switch ${p.id}, ${c.closed[p.id] ? "closed" : "open"}. Press to toggle.`}
                    onClick={() => toggle(p)}
                    onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), toggle(p))}
                  >
                    <rect x={-SYM} y={-16} width={SYM * 2} height={32} fill="transparent" />
                    <line className="lv-part" x1={-23} y1={0} x2={-14} y2={0} style={{ stroke: color }} />
                    <line className="lv-part" x1={14} y1={0} x2={23} y2={0} style={{ stroke: color }} />
                    <line className="lv-part" x1={-14} y1={0} x2={c.closed[p.id] ? 14 : 9} y2={c.closed[p.id] ? 0 : -14} style={{ stroke: color }} />
                    <circle cx={-14} cy={0} r={2.5} style={{ fill: color }} />
                    <circle cx={14} cy={0} r={2.5} style={{ fill: color }} />
                  </g>
                )}
                {p.kind === "capacitor" && (
                  <g className="lv-part" style={{ stroke: color }}>
                    <line x1={-23} y1={0} x2={-4} y2={0} />
                    <line x1={-4} y1={-11} x2={-4} y2={11} />
                    <line x1={4} y1={-11} x2={4} y2={11} />
                    <line x1={4} y1={0} x2={23} y2={0} />
                    <rect x={-3} y={-10} width={6} height={20} style={{ fill: color, stroke: "none", opacity: Math.min(0.8, Math.abs(r?.v ?? 0) / maxBattery) }} />
                  </g>
                )}
              </g>
              <text className="lv-part-label" x={lx} y={ly - 1} textAnchor={anchor}>
                {p.id}
                {value !== undefined && value !== null && p.kind !== "switch" ? ` ${si(value, unitOf(p.kind))}` : ""}
                {p.kind === "switch" ? (c.closed[p.id] ? " closed" : " open") : ""}
              </text>
              {r && p.kind !== "switch" && (
                <text className="lv-part-label is-faint" x={lx} y={ly + 12} textAnchor={anchor}>
                  {si(Math.abs(r.i), "A")}
                </text>
              )}
            </g>
          );
        })}
        {spec.nodes.map((id) => {
          const p = layout.pos[id];
          return (
            <g key={id}>
              <circle className="lv-junction" cx={p[0]} cy={p[1]} r={4} />
              {sol && (
                <text className="lv-volt" x={p[0]} y={p[1] - 9} textAnchor="middle">
                  {id === spec.ground ? "0 V ⏚" : si(sol.volts[id], "V")}
                </text>
              )}
            </g>
          );
        })}
      </svg>
      {cap && hist.current.length > 1 && (
        <svg className="lv-svg lv-sim-plot" viewBox={`0 0 ${W} 110`} role="img" aria-label={`Voltage on ${cap.id} over time`}>
          <line className="lv-axis" x1={44} x2={W - 14} y1={92} y2={92} />
          <path className="lv-curve" style={{ stroke: COLORS[2] }} d={hist.current.map((v, i) => `${i ? "L" : "M"}${(44 + (i / Math.max(1, hist.current.length - 1)) * (W - 58)).toFixed(1)},${(92 - (Math.abs(v) / maxBattery) * 78).toFixed(1)}`).join("")} />
          <text className="lv-axis-label" x={W - 14} y={38} textAnchor="end">
            voltage on {cap.id}
          </text>
          <text className="lv-tick" x={W - 14} y={106} textAnchor="end">
            time →
          </text>
        </svg>
      )}
      {c.hasCapacitor() && <PlayBar running={running} onToggle={() => setRunning(!running)} onReset={() => (reset(), setRunning(false))} status={`t = ${c.t.toFixed(2)} s`} />}
      {sol && (
        <table className="lv-circuit-table">
          <thead>
            <tr>
              <th>part</th>
              <th>volts</th>
              <th>amps</th>
              <th>watts</th>
            </tr>
          </thead>
          <tbody>
            {spec.parts.filter((p) => p.kind !== "wire").map((p) => (
              <tr key={p.id}>
                <td>{p.id}</td>
                <td>{si(Math.abs(sol.parts[p.id].v), "V")}</td>
                <td>{si(Math.abs(sol.parts[p.id].i), "A")}</td>
                <td>{p.kind === "battery" ? `supplies ${si(-sol.parts[p.id].p, "W")}` : si(sol.parts[p.id].p, "W")}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {spec.parts.some((p) => p.kind === "switch") && <p className="lv-note">Click a switch to open or close it.</p>}
      {spec.params.length > 0 && (
        <div className="lv-controls">
          {spec.params.map((s) => (
            <label key={s.name} className="lv-slider">
              <span>
                {s.label} = <b>{fmt(vals[s.name])}</b>
              </span>
              <Range
                min={s.min}
                max={s.max}
                step={s.step}
                value={vals[s.name]}
                onChange={(e) => {
                  const v = Number(e.target.value);
                  circuit.current.params[s.name] = v;
                  setVals((o) => ({ ...o, [s.name]: v }));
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

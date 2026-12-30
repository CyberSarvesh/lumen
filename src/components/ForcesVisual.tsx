// The forces on one object, all drawn to one scale from its middle, and what
// they add up to.
import React, { useMemo, useRef, useState } from "react";
import { solve, type Force, type ForcesSpec } from "../lib/forces";
import { COLORS, fmt, Range, W } from "./visualKit";

const H = 380;
const RAD = Math.PI / 180;
const COLOR: Record<Force["id"], string> = { weight: COLORS[1], normal: COLORS[2], friction: COLORS[5], push: COLORS[0], tension: COLORS[0], given: COLORS[0] };
const GIVEN = [COLORS[0], COLORS[1], COLORS[2], COLORS[4], COLORS[5]];
const n = (v: number) => fmt(+v.toFixed(v < 10 ? 2 : 1));

export const ForcesVisual: React.FC<{ spec: ForcesSpec }> = ({ spec }) => {
  const [v, setV] = useState(spec.start);
  const [split, setSplit] = useState(false);
  const r = useMemo(() => solve(spec, v), [spec, v]);
  const slope = spec.setup === "slope";
  const tilt = slope ? v.angle : 0;
  const [cx, cy] = slope ? [W * 0.47, H * 0.52] : spec.setup === "flat" ? [W / 2, H * 0.55] : [W / 2, H * 0.5];
  const biggest = Math.max(1e-9, r.net.size, ...r.forces.map((f) => f.size));
  // The scale only ever shrinks, so an arrow that grows on a slider is seen to grow.
  const top = useRef(0);
  top.current = Math.max(top.current, biggest);
  const k = 128 / top.current;
  const tip = (size: number, angle: number) => [cx + size * k * Math.cos(angle * RAD), cy - size * k * Math.sin(angle * RAD)] as const;

  const arrow = (size: number, angle: number, color: string, cls: string, label: string, side = 0) => {
    const [x, y] = tip(size, angle);
    const [ux, uy] = [Math.cos(angle * RAD), -Math.sin(angle * RAD)];
    const long = size * k;
    if (long < 1.5) return null;
    const head = Math.min(13, long);
    const [lx, ly] = [x + ux * 12 - uy * side, y + uy * 12 + ux * side];
    return (
      <g key={`${cls}${label}${angle}`} className={cls} style={{ stroke: color, fill: color }}>
        <line x1={cx} y1={cy} x2={x - ux * head * 0.8} y2={y - uy * head * 0.8} />
        <path d={`M${x},${y}L${x - ux * head - uy * head * 0.45},${y - uy * head + ux * head * 0.45}L${x - ux * head + uy * head * 0.45},${y - uy * head - ux * head * 0.45}Z`} />
        {label && (
          <text x={Math.max(6, Math.min(W - 6, lx))} y={ly + (uy > 0.6 ? 12 : uy < -0.6 ? -2 : 5)} textAnchor={ux > 0.35 ? "start" : ux < -0.35 ? "end" : "middle"}>
            {label}
          </text>
        )}
      </g>
    );
  };

  const B = 34; // half the block
  const ground = () => {
    if (spec.setup === "free") return null;
    if (spec.setup === "hanging") {
      const one = v.left >= 89.999 && v.right >= 89.999;
      const up = (a: number, dir: number) => {
        const top = 14;
        const run = Math.min((cy - B - top) / Math.tan(Math.max(a, 1) * RAD), W / 2 - 14);
        return <line key={dir} className="fo-rope" x1={cx} y1={cy - B} x2={cx + dir * run} y2={cy - B - run * Math.tan(Math.min(a, 89.99) * RAD)} />;
      };
      return (
        <>
          <line className="fo-ground" x1={0} x2={W} y1={14} y2={14} />
          {one ? <line className="fo-rope" x1={cx} y1={cy - B} x2={cx} y2={14} /> : [up(v.left, -1), up(v.right, 1)]}
        </>
      );
    }
    // The surface passes under the block, at its own tilt.
    const [ux, uy] = [Math.cos(tilt * RAD), -Math.sin(tilt * RAD)];
    const [fx, fy] = [cx + B * Math.sin(tilt * RAD), cy + B * Math.cos(tilt * RAD)];
    const at = (s: number) => [fx + ux * s, fy + uy * s];
    const [a, b] = [at(-250), at(250)];
    return (
      <>
        <polygon className="fo-hill" points={slope ? `${a} ${b} ${b[0]},${Math.max(a[1], b[1])}` : `${a} ${b} ${b[0]},${H} ${a[0]},${H}`} />
        <line className="fo-ground" x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} />
        {slope && tilt > 3 && (
          <text className="fo-angle" x={a[0] + 58} y={a[1] - 8}>
            {n(tilt)}°
          </text>
        )}
      </>
    );
  };

  const way =
    r.net.size === 0 ? "" : slope ? (Math.cos((r.net.angle - tilt) * RAD) > 0 ? "up the slope" : "down the slope") : Math.abs(Math.sin(r.net.angle * RAD)) < 0.02 ? (Math.cos(r.net.angle * RAD) > 0 ? "to the right" : "to the left") : Math.abs(Math.cos(r.net.angle * RAD)) < 0.02 ? (Math.sin(r.net.angle * RAD) > 0 ? "upwards" : "downwards") : `at ${n(r.net.angle)}°`;
  const friction = r.forces.find((f) => f.id === "friction");
  const says =
    r.net.size === 0
      ? `The forces balance: it stays as it is.${friction && r.mostFriction ? ` Friction is ${n(friction.size)} N, just as much as it takes. It could go up to ${n(r.mostFriction)} N.` : ""}`
      : `Together they are ${n(r.net.size)} N ${way}.${r.accel !== null ? ` It speeds up by ${n(r.accel)} m/s every second.` : ""}${r.lifted ? " It is lifted off the surface." : ""}`;
  const weight = r.forces.find((f) => f.id === "weight");

  return (
    <>
      <svg className="lv-svg" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Forces on the ${spec.object}: ${r.forces.map((f) => `${f.name} ${n(f.size)} newtons`).join(", ")}. ${says}`}>
        {ground()}
        <g transform={`rotate(${-tilt} ${cx} ${cy})`}>
          <rect className="fo-block" x={cx - B} y={cy - B} width={B * 2} height={B * 2} rx={7} />
        </g>
        {r.net.size > 0 && r.forces.length > 1 && arrow(r.net.size, r.net.angle, "var(--text)", "fo-net", "")}
        {split &&
          slope &&
          weight && [
            arrow(weight.size * Math.sin(tilt * RAD), 180 + tilt, COLOR.weight, "fo-part", `${n(weight.size * Math.sin(tilt * RAD))} N along`, 14),
            arrow(weight.size * Math.cos(tilt * RAD), 270 + tilt, COLOR.weight, "fo-part", `${n(weight.size * Math.cos(tilt * RAD))} N into`, -10),
          ]}
        {r.forces.map((f, i) => arrow(f.size, f.angle, f.id === "given" ? GIVEN[i % GIVEN.length] : COLOR[f.id], "fo-force", `${f.name} ${n(f.size)} N`))}
        <circle className="fo-middle" cx={cx} cy={cy} r={4} />
      </svg>
      <p className="lv-readout" aria-live="polite">
        {says}
      </p>
      {spec.knobs.length > 0 && (
        <div className="lv-sliders">
          {spec.knobs.map((s) => (
            <label key={s.name} className="lv-slider">
              <span>{s.label}</span>
              <Range min={s.min} max={s.max} step={s.step} value={v[s.name]} onChange={(e) => setV((o) => ({ ...o, [s.name]: Number(e.target.value) }))} aria-label={s.label} aria-valuetext={`${n(v[s.name])} ${s.unit}`} />
              <output>
                {n(v[s.name])}
                {s.unit === "°" ? "°" : ` ${s.unit}`}
              </output>
            </label>
          ))}
        </div>
      )}
      <div className="lv-sim-bar">
        {slope && (
          <label className="lv-check">
            <input type="checkbox" checked={split} onChange={(e) => setSplit(e.target.checked)} /> Split the weight along the slope
          </label>
        )}
        {r.net.size > 0 && r.forces.length > 1 && (
          <span className="lv-check">
            <i className="fo-key" /> all of them together
          </span>
        )}
      </div>
      {spec.setup !== "free" && <p className="lv-note">Only the forces on the {spec.object} are drawn, all to one scale. It starts at rest, and air resistance is left out{spec.setup === "hanging" ? "" : ". One μ is used for resting and sliding"}.</p>}
    </>
  );
};

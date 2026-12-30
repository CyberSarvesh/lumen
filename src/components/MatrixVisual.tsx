// A matrix as what it does to the plane: the grid moves, the unit square shows
// what becomes of areas, and the two basis arrows can be dragged to change it.
import React, { useMemo, useRef, useState } from "react";
import { apply, det, eigen, IDENTITY, partly, times, type M2, type MatrixSpec, type V2 } from "../lib/matrix";
import { PlayBar, prefersReducedMotion, useLoop } from "./simKit";
import { COLORS, fmt, Range, svgPoint, W } from "./visualKit";

const H = 400;
const HALF: V2 = [W / 2, H / 2];
/** Colours for the arrows: never the violet, which means a mix-up. */
const [I_HAT, J_HAT, MINE] = [COLORS[1], COLORS[2], COLORS[0]];
const NEAR = 1e-9;
const tidy = (v: number) => Math.round(v * 4) / 4;
const show = (v: number) => fmt(Math.abs(v) < NEAR ? 0 : +v.toFixed(2)).replace("-", "−");
/** The first one over the first part of the slider, the second over the rest. */
const upTo = (a: M2, b: M2 | null, t: number): M2 => (!b ? partly(a, t) : t <= 1 ? partly(a, t) : times(partly(b, t - 1), a));

const Table: React.FC<{ m: M2; name?: string }> = ({ m, name }) => (
  <span className="mt-table" role="img" aria-label={`${name ?? "matrix"}: rows ${m.map((r) => r.map(show).join(" ")).join(" and ")}`}>
    {m.map((r, i) =>
      r.map((v, j) => (
        <span key={`${i}${j}`} style={{ color: j ? J_HAT : I_HAT }}>
          {show(v)}
        </span>
      ))
    )}
  </span>
);

export const MatrixVisual: React.FC<{ spec: MatrixSpec }> = ({ spec }) => {
  const [matrix, setMatrix] = useState<M2>(spec.matrix);
  const end = spec.then ? 2 : 1;
  const [t, setT] = useState(() => (prefersReducedMotion() ? end : 0));
  const [running, setRunning] = useState(() => !prefersReducedMotion());
  const [lines, setLines] = useState(spec.eigen);
  const [drag, setDrag] = useState<0 | 1 | null>(null);
  const svg = useRef<SVGSVGElement | null>(null);
  useLoop(running, (dt) => {
    const next = Math.min(end, t + dt / 1.6);
    setT(next);
    if (next >= end) setRunning(false);
  });

  const whole = spec.then ? times(spec.then, matrix) : matrix;
  const now = upTo(matrix, spec.then, t);
  // One scale for the whole move, so nothing jumps: room for where everything ends up.
  const reach = useMemo(() => {
    const stops = [IDENTITY, spec.matrix, ...(spec.then ? [times(spec.then, spec.matrix)] : [])];
    const points = stops.flatMap((m) => [apply(m, [1, 0]), apply(m, [0, 1]), apply(m, [1, 1]), ...(spec.vector ? [apply(m, spec.vector)] : [])]);
    return Math.max(2.2, ...points.map(([x, y]) => Math.max(Math.abs(x) / 1.5, Math.abs(y)))) * 1.2;
  }, [spec]);
  const k = H / 2 / reach;
  const at = ([x, y]: V2) => `${(HALF[0] + x * k).toFixed(1)},${(HALF[1] - y * k).toFixed(1)}`;
  const px = ([x, y]: V2): V2 => [HALF[0] + x * k, HALF[1] - y * k];

  const grid = useMemo(() => {
    // Enough lines to fill the picture however far they are squeezed together.
    const n = Math.min(30, Math.ceil(reach * 3.2));
    return { n, wide: n };
  }, [reach]);
  const line = (m: M2, a: V2, b: V2) => `M${at(apply(m, a))}L${at(apply(m, b))}`;
  const sheet = (m: M2) => Array.from({ length: 2 * grid.n + 1 }, (_, i) => i - grid.n).map((i) => line(m, [i, -grid.wide], [i, grid.wide]) + line(m, [-grid.wide, i], [grid.wide, i])).join("");

  const arrow = (v: V2, color: string, label: string, faint = false) => {
    const [x, y] = px(v);
    const len = Math.hypot(x - HALF[0], y - HALF[1]);
    const [ux, uy] = len > 1 ? [(x - HALF[0]) / len, (y - HALF[1]) / len] : [1, 0];
    return (
      <g className={faint ? "mt-ghost" : undefined} style={{ stroke: color, fill: color }}>
        <line x1={HALF[0]} y1={HALF[1]} x2={x - ux * 9} y2={y - uy * 9} className="mt-arrow" />
        {len > 6 && <path className="mt-head" d={`M${x},${y}L${x - ux * 12 - uy * 5.5},${y - uy * 12 + ux * 5.5}L${x - ux * 12 + uy * 5.5},${y - uy * 12 - ux * 5.5}Z`} />}
        {!faint && (
          <text className="mt-name" x={x + ux * 14} y={y + uy * 14 + 5} textAnchor="middle">
            {label}
          </text>
        )}
      </g>
    );
  };

  const change = (col: 0 | 1, to: V2) => {
    setRunning(false);
    setT(end);
    setMatrix((m) => [
      [col === 0 ? to[0] : m[0][0], col === 1 ? to[0] : m[0][1]],
      [col === 0 ? to[1] : m[1][0], col === 1 ? to[1] : m[1][1]],
    ]);
  };
  const move = (e: React.PointerEvent) => {
    if (drag === null) return;
    const p = svgPoint(svg.current!, e);
    const top = reach * 0.95;
    const keep = (v: number, far: number) => tidy(Math.max(-far, Math.min(far, v)));
    change(drag, [keep((p.x - HALF[0]) / k, top * 1.5), keep((HALF[1] - p.y) / k, top)]);
  };
  // Dragged only where the arrow is the matrix's own column: one matrix, fully applied.
  const canDrag = !spec.then;
  const own = eigen(whole);
  const area = det(whole);
  const say =
    Math.abs(area) < NEAR
      ? "It squashes the whole plane flat: the determinant is 0, and there is no way back."
      : `Areas ${Math.abs(Math.abs(area) - 1) < NEAR ? "stay the same" : `become ${show(Math.abs(area))} times as large`}${area < 0 ? ", and the plane is turned over" : ""}. The determinant is ${show(area)}.`;
  const grows = (v: number) => (Math.abs(v) < NEAR ? "squashed to nothing" : `${v < 0 ? "turned to point the other way, " : ""}${Math.abs(Math.abs(v) - 1) < NEAR ? "the same length" : `${show(Math.abs(v))} times as long`}`);
  const kept =
    own.kind === "none"
      ? "It turns every direction, so there are no (real) eigenvectors."
      : own.kind === "all"
        ? `Every direction keeps its line: each one is an eigenvector, ${grows(own.value)}.`
        : `Eigenvectors: ${own.pairs.map((p) => `along (${show(p.dir[0])}, ${show(p.dir[1])}), ${grows(p.value)}`).join("; ")}.`;

  return (
    <>
      <svg
        ref={svg}
        className="lv-svg mt-svg"
        viewBox={`0 0 ${W} ${H}`}
        role="group"
        aria-label={`What the matrix does to the plane. (1, 0) lands on (${whole.map((r) => show(r[0])).join(", ")}) and (0, 1) on (${whole.map((r) => show(r[1])).join(", ")}).`}
        onPointerMove={move}
        onPointerUp={() => setDrag(null)}
        onPointerCancel={() => setDrag(null)}
      >
        <path className="mt-still" d={sheet(IDENTITY)} />
        <path className="mt-moved" d={sheet(now)} />
        <path className="mt-axes" d={line(now, [-grid.wide, 0], [grid.wide, 0]) + line(now, [0, -grid.wide], [0, grid.wide])} />
        <polygon className="mt-square" points={([[0, 0], [1, 0], [1, 1], [0, 1]] as V2[]).map((p) => at(apply(now, p))).join(" ")} />
        {lines &&
          own.kind === "some" &&
          own.pairs.map((p, i) => <path key={i} className="mt-eigen" d={line(IDENTITY, [-p.dir[0] * 60, -p.dir[1] * 60], [p.dir[0] * 60, p.dir[1] * 60])} />)}
        {spec.vector && arrow(spec.vector, MINE, "", true)}
        {spec.vector && arrow(apply(now, spec.vector), MINE, "v")}
        {arrow(apply(now, [1, 0]), I_HAT, "i")}
        {arrow(apply(now, [0, 1]), J_HAT, "j")}
        {canDrag &&
          t >= end &&
          ([0, 1] as const).map((c) => {
            const v: V2 = [matrix[0][c], matrix[1][c]];
            const [x, y] = px(v);
            return (
              <circle
                key={c}
                className="mt-grip"
                cx={x}
                cy={y}
                r={16}
                tabIndex={0}
                role="button"
                aria-label={`Where ${c ? "(0, 1)" : "(1, 0)"} lands, now (${show(v[0])}, ${show(v[1])}). Drag it, or use the arrow keys.`}
                onPointerDown={(e) => {
                  e.currentTarget.setPointerCapture(e.pointerId);
                  setDrag(c);
                }}
                onKeyDown={(e) => {
                  const by = ({ ArrowLeft: [-0.25, 0], ArrowRight: [0.25, 0], ArrowUp: [0, 0.25], ArrowDown: [0, -0.25] } as Record<string, V2>)[e.key];
                  if (!by) return;
                  e.preventDefault();
                  change(c, [tidy(v[0] + by[0]), tidy(v[1] + by[1])]);
                }}
              />
            );
          })}
      </svg>
      <div className="mt-row">
        <Table m={matrix} name="matrix" />
        {spec.then && (
          <>
            <span>then</span>
            <Table m={spec.then} name="second matrix" />
            <span>is</span>
            <Table m={whole} name="both together" />
          </>
        )}
        <Range className="mt-slide" min={0} max={end} step={0.01} value={t} onChange={(e) => (setRunning(false), setT(Number(e.target.value)))} aria-label="How far it has moved" aria-valuetext={`${Math.round((t / end) * 100)}%`} />
      </div>
      <PlayBar
        running={running}
        done={t >= end}
        onToggle={() => {
          if (!running && t >= end) setT(0);
          setRunning(!running);
        }}
        onReset={() => {
          setRunning(false);
          setT(0);
          setMatrix(spec.matrix);
        }}
      >
        <label className="lv-check">
          <input type="checkbox" checked={lines} onChange={(e) => setLines(e.target.checked)} /> Directions that keep their line
        </label>
      </PlayBar>
      <p className="lv-readout" aria-live="polite">
        {say} {lines && kept}
      </p>
      {canDrag && t >= end && <p className="lv-note">Drag the tip of i or j to change the matrix.</p>}
    </>
  );
};

// A 3D graph you can turn: a surface z = f(x, y) with a point to move on it,
// arrows, or a curve through space. Drawn back to front on a canvas.
import React, { useEffect, useMemo, useRef, useState } from "react";
import { useThemeVersion } from "@components/themeVersion";
import type { Params } from "../lib/expr";
import { cross, floorArrow, heights, project, size, slopes, type SurfaceSpec, type Turn, type V3 } from "../lib/space";
import { niceTicks, prettyExpr } from "../lib/visual";
import { useTurn } from "./turning";
import { fmt, Range, W } from "./visualKit";

const H = 440;
const N = 30;
const ROOM = 152; // half the box, in pixels: its corners stay in the picture as it turns
const START: Turn = { yaw: -0.65, pitch: 0.5 };
const f2 = (v: number) => fmt(Math.abs(v) < 5e-3 ? 0 : +v.toFixed(2)).replace("-", "−");
const hexOf = (c: string): [number, number, number] => {
  const m = c.trim().match(/^#(..)(..)(..)/);
  return m ? [1, 2, 3].map((i) => parseInt(m[i], 16)) as [number, number, number] : [160, 180, 255];
};

export const SurfaceVisual: React.FC<{ spec: SurfaceSpec }> = ({ spec }) => {
  const { f, curve } = spec;
  const [env, setEnv] = useState<Params>(() => Object.fromEntries(spec.sliders.map((s) => [s.name, s.value])));
  const middle: [number, number] = [spec.x[0] + (spec.x[1] - spec.x[0]) * 0.7, spec.y[0] + (spec.y[1] - spec.y[0]) * 0.65];
  const [p, setP] = useState(spec.point ?? middle);
  const [on, setOn] = useState(!!spec.point || spec.gradient);
  const { turn, handlers, look, reset } = useTurn(START);
  const canvas = useRef<HTMLCanvasElement | null>(null);
  const theme = useThemeVersion();
  const [wide, setWide] = useState(W);

  useEffect(() => {
    const c = canvas.current;
    if (!c || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(([e]) => e.contentRect.width > 0 && setWide(e.contentRect.width));
    ro.observe(c);
    return () => ro.disconnect();
  }, []);

  const product = spec.cross ? cross(spec.vectors[0].to, spec.vectors[1].to) : null;
  const arrows = useMemo(() => [...spec.vectors, ...(product ? [{ to: product, label: `${spec.vectors[0].label} × ${spec.vectors[1].label}` }] : [])], [spec]); // eslint-disable-line react-hooks/exhaustive-deps

  /** The points to show, the box round them, and how a place in it is scaled. */
  const world = useMemo(() => {
    const z = f ? Array.from({ length: N + 1 }, (_, j) => Array.from({ length: N + 1 }, (_, i) => f(spec.x[0] + ((spec.x[1] - spec.x[0]) * i) / N, spec.y[0] + ((spec.y[1] - spec.y[0]) * j) / N, env))) : null;
    const line = curve ? Array.from({ length: 401 }, (_, i) => curve.at(curve.t[0] + ((curve.t[1] - curve.t[0]) * i) / 400, env)).filter((q) => q.every(Number.isFinite)) : [];
    let [bx, by, bz] = [spec.x, spec.y, z ? heights(z.flat()) : ([0, 0] as [number, number])];
    if (!z) {
      const all: V3[] = [[0, 0, 0], ...line, ...arrows.map((a) => a.to)];
      const ends = [0, 1, 2].map((k) => [Math.min(...all.map((q) => q[k])), Math.max(...all.map((q) => q[k]))]);
      const pad = arrows.length ? 0.08 * Math.max(...ends.map(([a, b]) => b - a)) : 0;
      const box = (k: number): [number, number] => [ends[k][0] - pad, ends[k][1] + pad];
      [bx, by, bz] = [box(0), box(1), box(2)].map(([a, b]) => (b - a < 1e-6 ? [a - 1, b + 1] : [a, b])) as [number, number][];
    }
    const flat = Math.max(bx[1] - bx[0], by[1] - by[0]);
    const tall = bz[1] - bz[0];
    // True to scale when that still looks like something; else the height is fitted.
    const even = tall / flat > 0.35 && tall / flat < 1.7;
    const k = (even ? 2 * Math.min(1, 0.85 / (tall / flat)) : 2) / flat;
    const kz = even ? k : 1.35 / tall;
    const mid = [bx, by, bz].map(([a, b]) => (a + b) / 2);
    return { z, line, bx, by, bz, even, place: ([x, y, h]: V3): V3 => [(x - mid[0]) * k, (y - mid[1]) * k, (h - mid[2]) * kz] };
  }, [spec, env, f, curve, arrows]);

  const here = f && on ? { z: f(p[0], p[1], env), s: slopes(f, p[0], p[1], env) } : null;
  const ok = here && [here.z, ...here.s].every(Number.isFinite);

  useEffect(() => {
    const c = canvas.current;
    const g = c?.getContext("2d");
    if (!c || !g) return;
    const css = getComputedStyle(c);
    const v = (n: string) => css.getPropertyValue(n).trim();
    const dpr = Math.min(3, window.devicePixelRatio || 1);
    const k = (wide / W) * dpr;
    c.width = Math.round(W * k);
    c.height = Math.round(H * k);
    g.setTransform(k, 0, 0, k, 0, 0);
    g.clearRect(0, 0, W, H);
    g.lineJoin = "round";
    // Letters keep their size on a phone, where the picture is smaller.
    const small = Math.max(1, Math.min(1.9, W / Math.max(wide, 1) / 1.05));
    const font = (px: number, weight = 500) => `${weight} ${px * small}px ${v("--font-ui") || "sans-serif"}`;
    const at = (q: V3) => {
      const s = project(world.place(q), turn);
      return [W / 2 + s.u * ROOM, H / 2 + 4 - s.v * ROOM, s.near] as const;
    };
    const stroke = (pts: (readonly [number, number, number])[], color: string, w: number, dash: number[] = []) => {
      g.beginPath();
      pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
      g.strokeStyle = color;
      g.lineWidth = w;
      g.setLineDash(dash);
      g.stroke();
      g.setLineDash([]);
    };
    const text = (s: string, x: number, y: number, color: string, px = 12, weight = 500) => {
      g.font = font(px, weight);
      g.textAlign = "center";
      g.textBaseline = "middle";
      g.lineWidth = 4;
      g.strokeStyle = v("--canvas-bg");
      g.strokeText(s, x, y);
      g.fillStyle = color;
      g.fillText(s, x, y);
    };
    const { bx, by, bz } = world;
    const ticks = (b: [number, number]) => niceTicks(b[0], b[1], 4).filter((q) => q >= b[0] - 1e-9 && q <= b[1] + 1e-9);

    // The floor (or, from underneath, still the floor), with its numbers on the near sides.
    const floor = f || curve ? bz[0] : 0;
    for (const q of ticks(bx)) stroke([at([q, by[0], floor]), at([q, by[1], floor])], v("--canvas-grid"), 1);
    for (const q of ticks(by)) stroke([at([bx[0], q, floor]), at([bx[1], q, floor])], v("--canvas-grid"), 1);
    const nearY = at([bx[0], by[0], floor])[2] + at([bx[1], by[0], floor])[2] > at([bx[0], by[1], floor])[2] + at([bx[1], by[1], floor])[2] ? by[0] : by[1];
    const nearX = at([bx[0], by[0], floor])[2] + at([bx[0], by[1], floor])[2] > at([bx[1], by[0], floor])[2] + at([bx[1], by[1], floor])[2] ? bx[0] : bx[1];
    const out = (a: number, b: [number, number], d: number) => a + (a === b[1] ? 1 : -1) * (b[1] - b[0]) * d;
    const axis = v("--canvas-axis");
    stroke([at([bx[0], nearY, floor]), at([bx[1], nearY, floor])], axis, 1.4);
    stroke([at([nearX, by[0], floor]), at([nearX, by[1], floor])], axis, 1.4);
    const corner: [number, number] = [nearX === bx[0] ? bx[1] : bx[0], nearY];
    stroke([at([...corner, bz[0]]), at([...corner, bz[1]])], axis, 1.4);
    const faint = v("--text-faint");
    const flatOn = Math.abs(turn.pitch) > 1.35;
    ticks(bx).forEach((q) => text(f2(q), at([q, out(nearY, by, 0.07), floor])[0], at([q, out(nearY, by, 0.07), floor])[1], faint, 11));
    ticks(by).forEach((q) => text(f2(q), at([out(nearX, bx, 0.07), q, floor])[0], at([out(nearX, bx, 0.07), q, floor])[1], faint, 11));
    const soft = v("--text-soft");
    const [lx, ly] = [at([(bx[0] + bx[1]) / 2, out(nearY, by, 0.19), floor]), at([out(nearX, bx, 0.19), (by[0] + by[1]) / 2, floor])];
    text("x", lx[0], lx[1], soft, 15, 600);
    text("y", ly[0], ly[1], soft, 15, 600);
    if (!flatOn) {
      const side = at([...corner, bz[0]])[0] > W / 2 ? 1 : -1;
      ticks(bz).forEach((q) => text(f2(q), at([...corner, q])[0] + side * 19 * small, at([...corner, q])[1], faint, 11));
      text("z", at([...corner, bz[1]])[0], at([...corner, bz[1]])[1] - 15, soft, 15, 600);
    }

    if (world.z) {
      const [low, high] = [hexOf(v("--canvas-height")), hexOf(v("--k2500"))];
      const X = (i: number) => bx[0] + ((bx[1] - bx[0]) * i) / N;
      const Y = (j: number) => by[0] + ((by[1] - by[0]) * j) / N;
      const tall = bz[1] - bz[0];
      const cells: { near: number; h: number; q: (readonly [number, number, number])[] }[] = [];
      for (let j = 0; j < N; j++)
        for (let i = 0; i < N; i++) {
          const hs = [world.z[j][i], world.z[j][i + 1], world.z[j + 1][i + 1], world.z[j + 1][i]];
          if (hs.some((h) => !Number.isFinite(h) || h < bz[0] - tall * 0.02 || h > bz[1] + tall * 0.02)) continue;
          const q = [at([X(i), Y(j), hs[0]]), at([X(i + 1), Y(j), hs[1]]), at([X(i + 1), Y(j + 1), hs[2]]), at([X(i), Y(j + 1), hs[3]])];
          cells.push({ near: (q[0][2] + q[1][2] + q[2][2] + q[3][2]) / 4, h: (hs[0] + hs[1] + hs[2] + hs[3]) / 4, q });
        }
      cells.sort((a, b) => a.near - b.near);
      for (const c of cells) {
        const t = Math.max(0, Math.min(1, (c.h - bz[0]) / tall));
        const col = low.map((a, i) => Math.round(a + (high[i] - a) * t));
        g.beginPath();
        c.q.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
        g.closePath();
        g.fillStyle = `rgba(${col.join(",")},0.9)`;
        g.fill();
        g.strokeStyle = `rgba(${col.map((q) => Math.round(q * 0.62)).join(",")},0.75)`;
        g.lineWidth = 0.7;
        g.stroke();
      }
    }

    const arrow = (a: V3, b: V3, color: string, w = 3) => {
      const [p0, p1] = [at(a), at(b)];
      const n = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]);
      if (n < 3) return p1;
      const [ux, uy] = [(p1[0] - p0[0]) / n, (p1[1] - p0[1]) / n];
      const head = Math.min(12, n);
      stroke([p0, [p1[0] - ux * head * 0.8, p1[1] - uy * head * 0.8, 0]], color, w);
      g.beginPath();
      g.moveTo(p1[0], p1[1]);
      g.lineTo(p1[0] - ux * head - uy * head * 0.45, p1[1] - uy * head + ux * head * 0.45);
      g.lineTo(p1[0] - ux * head + uy * head * 0.45, p1[1] - uy * head - ux * head * 0.45);
      g.closePath();
      g.fillStyle = color;
      g.fill();
      return p1;
    };
    if (world.line.length > 1) stroke(world.line.map(at), v("--canvas-curve"), 2.8);
    const colors = [v("--canvas-curve"), v("--canvas-tangent"), v("--canvas-height"), v("--k3500"), v("--k1800"), v("--text")];
    arrows.forEach((a, i) => {
      const color = product && i === arrows.length - 1 ? v("--k3500") : colors[i % colors.length];
      const e = arrow([0, 0, 0], a.to, color, 3.2);
      // Its shadow on the floor says where it is.
      stroke([at(a.to), at([a.to[0], a.to[1], 0])], faint, 1, [3, 4]);
      stroke([at([0, 0, 0]), at([a.to[0], a.to[1], 0])], faint, 1, [3, 4]);
      text(a.label, e[0], e[1] - 13, color, 14, 600);
    });

    if (here && ok) {
      const base: V3 = [p[0], p[1], here.z];
      const [dx, dy] = [(bx[1] - bx[0]) * 0.17, (by[1] - by[0]) * 0.17];
      stroke([at(base), at([p[0], p[1], floor])], soft, 1, [3, 4]);
      stroke([at([p[0] - dx, p[1], here.z - here.s[0] * dx]), at([p[0] + dx, p[1], here.z + here.s[0] * dx])], v("--canvas-curve"), 3.4);
      stroke([at([p[0], p[1] - dy, here.z - here.s[1] * dy]), at([p[0], p[1] + dy, here.z + here.s[1] * dy])], v("--text"), 3.4);
      const n = Math.hypot(...here.s);
      if (n > 1e-6) {
        // One length for both ways, or it would point askew when x and y have different ranges.
        const [gx, gy] = floorArrow(here.s, Math.min(dx, dy) * 1.3);
        arrow([p[0], p[1], floor], [p[0] + gx, p[1] + gy, floor], v("--k3500"), 3);
      }
      const [x, y] = at(base);
      g.beginPath();
      g.arc(x, y, 6, 0, 7);
      g.fillStyle = v("--text");
      g.fill();
      g.lineWidth = 2;
      g.strokeStyle = v("--canvas-bg");
      g.stroke();
    }
  }, [world, turn, wide, theme, p, here, ok, f, curve, arrows, product]);

  const name = spec.expr ? `z = ${prettyExpr(spec.expr)}` : spec.vectors.length ? "arrows in space" : "a curve in space";
  const steep = here ? Math.hypot(...here.s) : 0;
  return (
    <>
      <canvas
        ref={canvas}
        className="sf-canvas"
        style={{ aspectRatio: `${W} / ${H}` }}
        role="application"
        aria-label={`3D graph of ${name}. Use the arrow keys to turn it.`}
        {...handlers}
      />
      <div className="lv-sim-bar">
        <button type="button" className="btn lv-sim-btn" onClick={() => look({ yaw: 0, pitch: Math.PI / 2 })}>
          From above
        </button>
        <button type="button" className="btn lv-sim-btn" onClick={() => look({ ...turn, pitch: 0 })}>
          From the side
        </button>
        <button type="button" className="btn lv-sim-btn" onClick={reset}>
          Reset
        </button>
        {f && (
          <label className="lv-check">
            <input type="checkbox" checked={on} onChange={(e) => setOn(e.target.checked)} /> A point on it
          </label>
        )}
        <span className="lv-check">{name}</span>
      </div>
      {here && (
        <p className="lv-readout" aria-live="polite">
          {ok ? (
            <>
              At ({f2(p[0])}, {f2(p[1])}) the height is {f2(here.z)}. <b style={{ color: "var(--canvas-curve)" }}>Going along x</b> the slope is {f2(here.s[0])}, <b>along y</b> it is {f2(here.s[1])}.{" "}
              {steep > 5e-3 ? (
                <>
                  <b style={{ color: "var(--k3500)" }}>Steepest way up</b>, the gradient: ({f2(here.s[0])}, {f2(here.s[1])}), a slope of {f2(steep)}. The arrow on the floor shows the way.
                </>
              ) : (
                "It is level here: the gradient is zero."
              )}
            </>
          ) : (
            "The surface has no slope to show at this point."
          )}
        </p>
      )}
      {product && (
        <p className="lv-readout">
          {arrows.at(-1)!.label} = ({product.map(f2).join(", ")}), at right angles to both. Its length, {f2(size(product))}, is the area between them.
        </p>
      )}
      {(here || spec.sliders.length > 0) && (
        <div className="lv-controls">
          {here &&
            ([0, 1] as const).map((i) => (
              <label key={i} className="lv-slider">
                <span>Point, {"xy"[i]}</span>
                <Range
                  min={[spec.x, spec.y][i][0]}
                  max={[spec.x, spec.y][i][1]}
                  step={([spec.x, spec.y][i][1] - [spec.x, spec.y][i][0]) / 80}
                  value={p[i]}
                  onChange={(e) => setP((o) => (i ? [o[0], Number(e.target.value)] : [Number(e.target.value), o[1]]))}
                  aria-label={`Point, ${"xy"[i]}`}
                />
                <output>{f2(p[i])}</output>
              </label>
            ))}
          {spec.sliders.map((s) => (
            <label key={s.name} className="lv-slider">
              <span>{s.label}</span>
              <Range min={s.min} max={s.max} step={s.step} value={env[s.name]} onChange={(e) => setEnv((o) => ({ ...o, [s.name]: Number(e.target.value) }))} aria-label={s.label} />
              <output>{fmt(env[s.name])}</output>
            </label>
          ))}
        </div>
      )}
      <p className="lv-note">Drag to turn it.{world.even ? "" : " The height is fitted to the picture, so slopes look steeper or flatter than they are; the numbers are right."}</p>
    </>
  );
};

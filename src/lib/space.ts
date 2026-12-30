// Three dimensions: turning and flattening points for the screen, and the 3D
// graph's description. Heights, slopes and cross products are worked out here.
import { parseExprWith, type Params } from "./expr";
import { num } from "./looseJson";
import type { Slider } from "./visual";

type Loose = Record<string, unknown>;
export type V3 = [number, number, number];

/** How a thing is turned: round its upright, and how far it is seen from above. In radians. */
export interface Turn {
  yaw: number;
  pitch: number;
}
/** Across and up on the screen, and how near the viewer. */
export function project([x, y, z]: V3, { yaw, pitch }: Turn): { u: number; v: number; near: number } {
  const [c, s, cp, sp] = [Math.cos(yaw), Math.sin(yaw), Math.cos(pitch), Math.sin(pitch)];
  const away = x * s + y * c;
  return { u: x * c - y * s, v: z * cp + away * sp, near: z * sp - away * cp };
}

export const add = (a: V3, b: V3, k = 1): V3 => [a[0] + k * b[0], a[1] + k * b[1], a[2] + k * b[2]];
export const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const size = (a: V3) => Math.sqrt(dot(a, a));
export const unit = (a: V3): V3 => {
  const n = size(a);
  return n < 1e-12 ? [0, 0, 1] : [a[0] / n, a[1] / n, a[2] / n];
};

export interface SurfaceSpec {
  type: "surface";
  title?: string;
  expr: string | null;
  f: ((x: number, y: number, env: Params) => number) | null;
  x: [number, number];
  y: [number, number];
  sliders: Slider[];
  point: [number, number] | null;
  gradient: boolean;
  curve: { at: (t: number, env: Params) => V3; t: [number, number]; label: string } | null;
  vectors: { to: V3; label: string }[];
  cross: boolean;
}

const span = (v: unknown, d: [number, number]): [number, number] => {
  if (!Array.isArray(v)) return d;
  const [a, b] = [num(v[0]), num(v[1])];
  return a !== null && b !== null && a !== b ? [Math.min(a, b), Math.max(a, b)] : d;
};
const obj = (v: unknown): Loose => (typeof v === "object" && v !== null && !Array.isArray(v) ? (v as Loose) : {});

/** "z = x^2 - y^2" or "f(x, y) = …", down to the formula. */
const bare = (v: unknown) => String(typeof v === "object" && v !== null ? ((v as Loose).expr ?? "") : v).replace(/^\s*(z|f\s*\(\s*x\s*,\s*y\s*\))\s*=/i, "").trim();

export function normalizeSurface(raw: Loose, title: string | undefined, sliders: Slider[]): SurfaceSpec {
  const names = sliders.map((s) => s.name);
  const list = raw.functions ?? raw.fns;
  const given = raw.z ?? raw.f ?? raw.expr ?? raw.surface ?? raw.function ?? (Array.isArray(list) ? list[0] : list);
  const expr = given === undefined ? null : bare(given);
  let f: SurfaceSpec["f"] = null;
  if (expr !== null) {
    try {
      const g = parseExprWith(expr, "x", ["y", ...names]);
      f = (x, y, env) => g(x, { ...env, y });
    } catch (e) {
      throw new Error(`Can't read "${expr}" as a formula in x and y: ${(e as Error).message}`);
    }
  }
  const c = obj(raw.curve);
  let curve: SurfaceSpec["curve"] = null;
  if (c.x !== undefined && c.y !== undefined && c.z !== undefined) {
    const [cx, cy, cz] = [c.x, c.y, c.z].map((e) => parseExprWith(String(e), "t", names));
    curve = { at: (t, env) => [cx(t, env), cy(t, env), cz(t, env)], t: span(c.t ?? raw.t, [0, 2 * Math.PI]), label: String(c.label ?? "") };
  }
  const vectors = (Array.isArray(raw.vectors) ? raw.vectors : []).slice(0, 6).flatMap((v, i) => {
    const o = obj(v);
    const at = Array.isArray(v) ? v : Array.isArray(o.to) ? o.to : [o.x, o.y, o.z];
    const [x, y, z] = [num(at[0]), num(at[1]), num(at[2] ?? 0)];
    return x === null || y === null || z === null ? [] : [{ to: [x, y, z] as V3, label: String(o.label ?? String.fromCharCode(97 + i)) }];
  });
  if (!f && !curve && vectors.length === 0) throw new Error('A 3D drawing needs "z": a formula in x and y, like "x^2 - y^2" (or "vectors": [[1, 2, 3]], or a "curve")');
  const range = span(raw.range, [-2, 2]);
  const x = span(raw.x ?? raw.xRange, range);
  const y = span(raw.y ?? raw.yRange, raw.x ? x : range);
  const p = Array.isArray(raw.point) ? raw.point : [obj(raw.point).x, obj(raw.point).y];
  const [px, py] = [num(p[0]), num(p[1])];
  const keep = (v: number, [a, b]: [number, number]) => Math.max(a, Math.min(b, v));
  return {
    type: "surface",
    title,
    expr,
    f,
    x,
    y,
    sliders,
    point: f && px !== null && py !== null ? [keep(px, x), keep(py, y)] : null,
    gradient: raw.gradient === true,
    curve,
    vectors,
    cross: raw.cross === true && vectors.length >= 2,
  };
}

/** The slopes along x and y at a point: how fast the height changes each way. */
export function slopes(f: NonNullable<SurfaceSpec["f"]>, x: number, y: number, env: Params): [number, number] {
  const h = 1e-4;
  return [(f(x + h, y, env) - f(x - h, y, env)) / (2 * h), (f(x, y + h, env) - f(x, y - h, env)) / (2 * h)];
}

/** The gradient as an arrow of this length on the floor: straight along the slopes. */
export function floorArrow([sx, sy]: [number, number], length: number): [number, number] {
  const n = Math.hypot(sx, sy) || 1;
  return [(sx / n) * length, (sy / n) * length];
}

/** The heights to show: all of them, or without the wildest few where the surface shoots off. */
export function heights(values: number[]): [number, number] {
  const v = values.filter(Number.isFinite).sort((a, b) => a - b);
  if (v.length === 0) return [-1, 1];
  const at = (q: number) => v[Math.min(v.length - 1, Math.max(0, Math.round(q * (v.length - 1))))];
  const [lo, hi, low, high] = [v[0], v[v.length - 1], at(0.03), at(0.97)];
  // Trimmed only where it really does shoot off: an ordinary bowl keeps its rim.
  const wild = hi - lo > 6 * (high - low);
  const [a, b] = wild ? [low, high] : [lo, hi];
  return b - a < 1e-9 ? [a - 1, a + 1] : [a, b];
}

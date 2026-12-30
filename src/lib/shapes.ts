// Two more kinds of drawing for ```visual blocks:
//   parametric / polar  curves given by x(t), y(t) or r(θ), with sliders
//   geometry            points, segments, polygons, circles and angles, with
//                       draggable points and live measurements

import { parseExprWith, type Params } from "./expr";
import { num } from "./looseJson";

export interface CurveSlider {
  name: string;
  min: number;
  max: number;
  value: number;
  step: number;
  label: string;
}

export interface ParametricSpec {
  type: "parametric";
  title?: string;
  polar: boolean;
  curves: { label: string; x: (t: number, env?: Params) => number; y: (t: number, env?: Params) => number; src: string }[];
  t: [number, number];
  sliders: CurveSlider[];
  view: { x: [number, number]; y: [number, number] } | null;
}

export type GeoShape =
  | { kind: "segment"; a: string; b: string; label: string }
  | { kind: "line"; a: string; b: string; label: string }
  | { kind: "polygon"; ids: string[]; label: string }
  | { kind: "circle"; center: string; radius: number | null; through: string | null; label: string }
  | { kind: "angle"; a: string; vertex: string; b: string; label: string };

export interface GeometrySpec {
  type: "geometry";
  title?: string;
  points: Record<string, [number, number]>;
  shapes: GeoShape[];
  draggable: string[];
  measure: boolean;
  view: { x: [number, number]; y: [number, number] } | null;
}

type Loose = Record<string, unknown>;
const isObj = (v: unknown): v is Loose => typeof v === "object" && v !== null && !Array.isArray(v);
const str = (v: unknown, d = ""): string => (typeof v === "string" ? v : typeof v === "number" ? String(v) : d);
const range2 = (v: unknown): [number, number] | null => {
  if (!Array.isArray(v) || v.length !== 2) return null;
  const a = num(v[0]);
  const b = num(v[1]);
  return a !== null && b !== null && a !== b ? [Math.min(a, b), Math.max(a, b)] : null;
};
const viewOf = (raw: Loose) => {
  const v = isObj(raw.view) ? raw.view : raw;
  const x = range2(v.x ?? raw.xRange);
  const y = range2(v.y ?? raw.yRange);
  return x && y ? { x, y } : null;
};

const LIMITS = { curves: 6, sliders: 4, points: 40, shapes: 60 };

/** "theta" and "θ" are just t to the parser. */
const unTheta = (s: string) => s.replace(/theta|θ/gi, "t");

export function normalizeParametric(raw: Loose, title: string | undefined, polar: boolean): ParametricSpec {
  const sliders: CurveSlider[] = (Array.isArray(raw.sliders) ? raw.sliders : Array.isArray(raw.params) ? raw.params : [])
    .slice(0, LIMITS.sliders)
    .filter(isObj)
    .map((s) => {
      const name = str(s.name);
      const min = num(s.min) ?? 0;
      const max = num(s.max) ?? 1;
      const lo = Math.min(min, max);
      const hi = Math.max(min, max) === lo ? lo + 1 : Math.max(min, max);
      return { name, min: lo, max: hi, value: Math.min(hi, Math.max(lo, num(s.value) ?? (lo + hi) / 2)), step: num(s.step) ?? (hi - lo) / 100, label: str(s.label, name) };
    });
  const names = sliders.map((s) => s.name);
  const compile = (src: string) => {
    try {
      return parseExprWith(unTheta(src), "t", names);
    } catch (e) {
      throw new Error(`Can't read "${src}": ${(e as Error).message}`);
    }
  };
  // Sent as x and y, but written with r: it is a polar curve.
  const first = Array.isArray(raw.curves) ? raw.curves[0] : undefined;
  if (!polar && isObj(first) && first.r !== undefined && first.x === undefined) polar = true;
  const list = Array.isArray(raw.curves) ? raw.curves : raw.functions !== undefined ? (Array.isArray(raw.functions) ? raw.functions : [raw.functions]) : raw.x !== undefined && raw.y !== undefined && !polar ? [{ x: raw.x, y: raw.y }] : [];
  const curves = list.slice(0, LIMITS.curves).map((c, i) => {
    if (polar) {
      const r = isObj(c) ? str(c.r ?? c.expr ?? c.f) : str(c);
      if (!r) throw new Error('A polar curve needs "r", e.g. "1 + cos(theta)"');
      const f = compile(r);
      return {
        src: r,
        label: isObj(c) && c.label !== undefined ? str(c.label) : list.length > 1 ? `r = ${r}` : "",
        x: (t: number, env?: Params) => f(t, env) * Math.cos(t),
        y: (t: number, env?: Params) => f(t, env) * Math.sin(t),
      };
    }
    if (!isObj(c)) throw new Error('A parametric curve needs {"x": "cos(t)", "y": "sin(t)"}');
    const xs = str(c.x);
    const ys = str(c.y);
    if (!xs || !ys) throw new Error('A parametric curve needs both "x" and "y" as expressions of t');
    return { src: `(${xs}, ${ys})`, label: c.label !== undefined ? str(c.label) : list.length > 1 ? `curve ${i + 1}` : "", x: compile(xs), y: compile(ys) };
  });
  if (curves.length === 0) throw new Error(polar ? 'A polar visual needs "functions": ["1 + cos(theta)"]' : 'A parametric visual needs "curves": [{"x": "cos(t)", "y": "sin(t)"}]');
  const t = range2(raw.t ?? raw.range ?? raw.theta) ?? (polar ? [0, 2 * Math.PI] : [0, 2 * Math.PI]);
  return { type: "parametric", title, polar, curves, t, sliders, view: viewOf(raw) };
}

export function normalizeGeometry(raw: Loose, title?: string): GeometrySpec {
  const points: Record<string, [number, number]> = {};
  const pin = raw.points;
  const entries: [string, unknown][] = isObj(pin) ? Object.entries(pin) : Array.isArray(pin) ? pin.filter(isObj).map((p) => [str(p.name ?? p.id ?? p.label), [p.x, p.y]] as [string, unknown]) : [];
  for (const [name, v] of entries.slice(0, LIMITS.points)) {
    const xy = Array.isArray(v) ? [num(v[0]), num(v[1])] : isObj(v) ? [num(v.x), num(v.y)] : [null, null];
    if (name && xy[0] !== null && xy[1] !== null) points[name] = [xy[0], xy[1]];
  }
  if (Object.keys(points).length === 0) throw new Error('A geometry visual needs "points": {"A": [0, 0], "B": [4, 0]}');
  const need = (n: unknown, what: string) => {
    const id = str(n);
    if (!(id in points)) throw new Error(`${what} uses a point "${id}" that isn't in "points"`);
    return id;
  };
  const shapes: GeoShape[] = [];
  for (const s of (Array.isArray(raw.shapes) ? raw.shapes : []).slice(0, LIMITS.shapes)) {
    if (!isObj(s)) continue;
    const label = str(s.label);
    const pair = (v: unknown, what: string): [string, string] => {
      if (!Array.isArray(v) || v.length < 2) throw new Error(`${what} needs two points, like ["A", "B"]`);
      return [need(v[0], what), need(v[1], what)];
    };
    if (s.segment !== undefined) {
      const [a, b] = pair(s.segment, "A segment");
      shapes.push({ kind: "segment", a, b, label });
    } else if (s.line !== undefined) {
      const [a, b] = pair(s.line, "A line");
      shapes.push({ kind: "line", a, b, label });
    } else if (s.polygon !== undefined) {
      const ids = Array.isArray(s.polygon) ? s.polygon.map((p) => need(p, "A polygon")) : [];
      if (ids.length < 3) throw new Error("A polygon needs at least three points");
      shapes.push({ kind: "polygon", ids, label });
    } else if (s.circle !== undefined) {
      const c = isObj(s.circle) ? s.circle : { center: s.circle, radius: s.radius, through: s.through };
      const center = need(c.center, "A circle");
      const radius = num(c.radius ?? c.r);
      const through = c.through !== undefined ? need(c.through, "A circle") : null;
      if (radius === null && through === null) throw new Error('A circle needs a "radius" or a point it goes "through"');
      shapes.push({ kind: "circle", center, radius: radius !== null && radius > 0 ? radius : null, through, label });
    } else if (s.angle !== undefined) {
      if (!Array.isArray(s.angle) || s.angle.length !== 3) throw new Error('An angle needs three points: ["B", "A", "C"] (the corner is the middle one)');
      shapes.push({ kind: "angle", a: need(s.angle[0], "An angle"), vertex: need(s.angle[1], "An angle"), b: need(s.angle[2], "An angle"), label });
    } else {
      throw new Error('Each shape needs one of: "segment", "line", "polygon", "circle", "angle"');
    }
  }
  const dragRaw = raw.draggable ?? raw.drag;
  const draggable = dragRaw === true ? Object.keys(points) : Array.isArray(dragRaw) ? dragRaw.map((d) => str(d)).filter((d) => d in points) : [];
  return { type: "geometry", title, points, shapes, draggable, measure: raw.measure !== false, view: viewOf(raw) };
}

// ------------------------------------------------------------------ maths

type P = [number, number];
export const dist = (a: P, b: P) => Math.hypot(a[0] - b[0], a[1] - b[1]);
/** The angle at `v` between rays to `a` and `b`, in degrees (0–180). */
export function angleDeg(a: P, v: P, b: P): number {
  const ux = a[0] - v[0];
  const uy = a[1] - v[1];
  const wx = b[0] - v[0];
  const wy = b[1] - v[1];
  const l = Math.hypot(ux, uy) * Math.hypot(wx, wy);
  if (l === 0) return 0;
  return (Math.acos(Math.max(-1, Math.min(1, (ux * wx + uy * wy) / l))) * 180) / Math.PI;
}
/** Shoelace formula. */
export function polygonArea(pts: P[]): number {
  let s = 0;
  for (let i = 0; i < pts.length; i++) {
    const [x1, y1] = pts[i];
    const [x2, y2] = pts[(i + 1) % pts.length];
    s += x1 * y2 - x2 * y1;
  }
  return Math.abs(s) / 2;
}

/** A window that holds `box`, padded, with equal x and y scale for an `aspect` (width/height) picture. */
export function equalView(box: { x0: number; x1: number; y0: number; y1: number }, aspect = 1.6): { x: [number, number]; y: [number, number] } {
  let w = box.x1 - box.x0 || 2;
  let h = box.y1 - box.y0 || 2;
  const cx = (box.x0 + box.x1) / 2;
  const cy = (box.y0 + box.y1) / 2;
  w *= 1.2;
  h *= 1.2;
  if (w / h < aspect) w = h * aspect;
  else h = w / aspect;
  return { x: [cx - w / 2, cx + w / 2], y: [cy - h / 2, cy + h / 2] };
}

// Field arrows: a little arrow at every point showing which way something
// pushes or flows, plus lines that follow it. Three kinds:
//   vector    {"fx": "-y", "fy": "x"}            wind, flow, spin
//   slope     {"dy": "x - y"}                    dy/dx at every point; click to draw a solution
//   charges   {"charges": [{x, y, q}]}           electric field of point charges (drag them)

import { parseExprWith, type Params } from "./expr";

export interface FieldSlider {
  name: string;
  min: number;
  max: number;
  value: number;
  step: number;
  label: string;
}
export interface Charge {
  x: number;
  y: number;
  q: number;
}
export interface FieldSpec {
  type: "field";
  title?: string;
  kind: "vector" | "slope" | "charges";
  fx: ((x: number, env?: Params) => number) | null;
  fy: ((x: number, env?: Params) => number) | null;
  dy: ((x: number, env?: Params) => number) | null;
  charges: Charge[];
  sliders: FieldSlider[];
  x: [number, number];
  y: [number, number];
  density: number;
  lines: boolean;
  start: [number, number][];
  draggable: boolean;
}

type Loose = Record<string, unknown>;
const isObj = (v: unknown): v is Loose => typeof v === "object" && v !== null && !Array.isArray(v);
const num = (v: unknown): number | null => (typeof v === "number" && isFinite(v) ? v : typeof v === "string" && v.trim() !== "" && isFinite(Number(v)) ? Number(v) : null);
const str = (v: unknown, d = ""): string => (typeof v === "string" ? v : typeof v === "number" ? String(v) : d);
const range2 = (v: unknown, d: [number, number]): [number, number] => {
  if (Array.isArray(v) && v.length === 2) {
    const a = num(v[0]);
    const b = num(v[1]);
    if (a !== null && b !== null && a !== b) return [Math.min(a, b), Math.max(a, b)];
  }
  return d;
};

export function normalizeField(raw: Loose, title?: string): FieldSpec {
  const sliders: FieldSlider[] = (Array.isArray(raw.sliders) ? raw.sliders : Array.isArray(raw.params) ? raw.params : []).slice(0, 4).filter(isObj).map((s) => {
    const name = str(s.name);
    const min = num(s.min) ?? 0;
    const max = num(s.max) ?? 1;
    const lo = Math.min(min, max);
    const hi = Math.max(min, max) === lo ? lo + 1 : Math.max(min, max);
    return { name, min: lo, max: hi, value: Math.min(hi, Math.max(lo, num(s.value) ?? (lo + hi) / 2)), step: num(s.step) ?? (hi - lo) / 100, label: str(s.label, name) };
  });
  // "y" is the second coordinate, so a slider can't be called y.
  const names = ["y", ...sliders.map((s) => s.name)];
  if (sliders.some((s) => s.name === "y" || s.name === "x")) throw new Error('A slider can\'t be called "x" or "y": those are the position');
  const compile = (src: string) => {
    try {
      return parseExprWith(src, "x", names);
    } catch (e) {
      throw new Error(`Can't read "${src}": ${(e as Error).message}`);
    }
  };
  const charges: Charge[] = (Array.isArray(raw.charges) ? raw.charges : []).slice(0, 8).filter(isObj).flatMap((c) => {
    const x = num(c.x);
    const y = num(c.y);
    return x !== null && y !== null ? [{ x, y, q: num(c.q ?? c.charge) ?? 1 }] : [];
  });
  const fxs = str(raw.fx ?? raw.u);
  const fys = str(raw.fy ?? raw.v);
  const dys = str(raw.dy ?? raw.slope);
  let kind: FieldSpec["kind"];
  if (charges.length) kind = "charges";
  else if (fxs && fys) kind = "vector";
  else if (dys) kind = "slope";
  else throw new Error('A field needs "fx" and "fy" (a vector field), or "dy" (a slope field), or "charges": [{"x": -1, "y": 0, "q": 1}]');
  const x = range2(raw.x ?? raw.xRange, [-5, 5]);
  const y = range2(raw.y ?? raw.yRange, [-5, 5]);
  const start = (Array.isArray(raw.start) ? (Array.isArray(raw.start[0]) ? raw.start : [raw.start]) : []).slice(0, 6).flatMap((p) => {
    const a = Array.isArray(p) ? num(p[0]) : null;
    const b = Array.isArray(p) ? num(p[1]) : null;
    return a !== null && b !== null ? [[a, b] as [number, number]] : [];
  });
  return {
    type: "field",
    title,
    kind,
    fx: kind === "vector" ? compile(fxs) : null,
    fy: kind === "vector" ? compile(fys) : null,
    dy: kind === "slope" ? compile(dys) : null,
    charges,
    sliders,
    x,
    y,
    density: Math.min(30, Math.max(5, Math.round(num(raw.density) ?? 16))),
    lines: raw.lines !== false && raw.streamlines !== false,
    start,
    draggable: raw.draggable !== false,
  };
}

type Vec = [number, number];

/** The field's direction and strength at a point. For a slope field the "strength" is 1. */
export function fieldAt(spec: FieldSpec, env: Params, x: number, y: number, charges: Charge[] = spec.charges): Vec {
  const e = { ...env, y };
  switch (spec.kind) {
    case "vector":
      return [spec.fx!(x, e), spec.fy!(x, e)];
    case "slope": {
      const m = spec.dy!(x, e);
      const n = Math.sqrt(1 + m * m);
      return [1 / n, m / n];
    }
    case "charges": {
      let ex = 0;
      let ey = 0;
      for (const c of charges) {
        const dx = x - c.x;
        const dy = y - c.y;
        const d2 = dx * dx + dy * dy + 0.01;
        const f = c.q / (d2 * Math.sqrt(d2));
        ex += dx * f;
        ey += dy * f;
      }
      return [ex, ey];
    }
  }
}

/**
 * Follow the field from (x0, y0) in small equal-length steps (RK4 on the
 * direction), forwards (dir 1) or backwards (dir -1). Stops on leaving the
 * window, a still point, a bad number, or reaching a charge that absorbs it.
 */
export function trace(spec: FieldSpec, env: Params, x0: number, y0: number, dir: 1 | -1 = 1, maxSteps = 400, charges: Charge[] = spec.charges): Vec[] {
  const w = spec.x[1] - spec.x[0];
  const h = Math.max(w, spec.y[1] - spec.y[0]) / 160;
  const dirAt = (x: number, y: number): Vec | null => {
    const [fx, fy] = fieldAt(spec, env, x, y, charges);
    const m = Math.hypot(fx, fy);
    return isFinite(m) && m > 1e-9 ? [(fx / m) * dir, (fy / m) * dir] : null;
  };
  const pts: Vec[] = [[x0, y0]];
  let x = x0;
  let y = y0;
  const padX = w * 0.05;
  const padY = (spec.y[1] - spec.y[0]) * 0.05;
  for (let i = 0; i < maxSteps; i++) {
    const k1 = dirAt(x, y);
    if (!k1) break;
    const k2 = dirAt(x + (h / 2) * k1[0], y + (h / 2) * k1[1]);
    const k3 = k2 && dirAt(x + (h / 2) * k2[0], y + (h / 2) * k2[1]);
    const k4 = k3 && dirAt(x + h * k3[0], y + h * k3[1]);
    if (!k2 || !k3 || !k4) break;
    x += (h / 6) * (k1[0] + 2 * k2[0] + 2 * k3[0] + k4[0]);
    y += (h / 6) * (k1[1] + 2 * k2[1] + 2 * k3[1] + k4[1]);
    if (!isFinite(x) || !isFinite(y)) break;
    pts.push([x, y]);
    if (x < spec.x[0] - padX || x > spec.x[1] + padX || y < spec.y[0] - padY || y > spec.y[1] + padY) break;
    // A line ends where it runs into a charge it is heading for.
    if (spec.kind === "charges" && charges.some((c) => Math.hypot(x - c.x, y - c.y) < h * 3 && (dir === 1 ? c.q < 0 : c.q > 0))) break;
  }
  return pts;
}

/** Starting points for the lines of force: a ring around each source charge, or a loose grid for a vector field. */
export function seeds(spec: FieldSpec, charges: Charge[] = spec.charges): { p: Vec; dir: 1 | -1 }[] {
  if (spec.kind === "slope") return spec.start.map((p) => ({ p, dir: 1 as const }));
  if (spec.kind === "charges") {
    const out: { p: Vec; dir: 1 | -1 }[] = [];
    const pos = charges.filter((c) => c.q > 0);
    const sources = pos.length ? pos : charges.filter((c) => c.q < 0);
    const dir: 1 | -1 = pos.length ? 1 : -1;
    for (const c of sources) {
      const n = Math.min(24, Math.max(6, Math.round(8 * Math.abs(c.q))));
      const r = (spec.x[1] - spec.x[0]) * 0.012 + 0.08;
      for (let i = 0; i < n; i++) {
        const a = (2 * Math.PI * i) / n + 0.1;
        out.push({ p: [c.x + r * Math.cos(a), c.y + r * Math.sin(a)], dir });
      }
    }
    return out;
  }
  const out: { p: Vec; dir: 1 | -1 }[] = [];
  const nx = 6;
  const ny = 4;
  for (let i = 0; i < nx; i++)
    for (let j = 0; j < ny; j++) {
      const p: Vec = [spec.x[0] + ((i + 0.5) / nx) * (spec.x[1] - spec.x[0]), spec.y[0] + ((j + 0.5) / ny) * (spec.y[1] - spec.y[0])];
      out.push({ p, dir: 1 }, { p, dir: -1 });
    }
  return out;
}

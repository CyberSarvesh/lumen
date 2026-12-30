// Visuals: a small description language for drawings, written as a fenced
// ```visual block (JSON) in any note or tutor reply. One renderer draws them
// all (components/Visual.tsx), so any topic can have a graph, chart, vector
// picture or diagram without a purpose-built instrument.
//
// Input is forgiving (the tutor and the learner both write it); normalize()
// turns it into a strict spec or a readable error.

import { parseExprWith, type Params } from "./expr";
import { num, readLoose } from "./looseJson";
import { normalizeSim, type SimSpec } from "./sim";
import { normalizeCircuit, type CircuitSpec } from "./circuit";
import { normalizeSteps, type StepsSpec } from "./steps";
import { normalizeTrials, type TrialsSpec } from "./trials";
import { normalizeField, type FieldSpec } from "./field";
import { normalizeGrid, type GridSpec } from "./grid";
import { normalizeParticles, type ParticleSpec } from "./particles";
import { normalizeForces, type ForcesSpec } from "./forces";
import { normalizeMolecule, type MoleculeSpec } from "./molecule";
import { normalizeSurface, type SurfaceSpec } from "./space";
import { normalizeMatrix, type MatrixSpec } from "./matrix";
import { normalizeGeometry, normalizeParametric, type GeometrySpec, type ParametricSpec } from "./shapes";

export interface Slider {
  name: string;
  min: number;
  max: number;
  value: number;
  step: number;
  label: string;
}

export interface FunctionSpec {
  type: "function";
  title?: string;
  variable: string;
  functions: { expr: string; label: string; f: (x: number, env?: Params) => number }[];
  x: [number, number];
  y: [number, number] | null; // null = fit to the curves
  points: { x: number; y: number | null; label: string }[];
  /** Draw the tangent to the first curve here, with a slider to move it. */
  tangent: number | null;
  /** Shade under the first curve between these x values (an integral). */
  shade: [number, number] | null;
  sliders: Slider[];
  xLabel: string;
  yLabel: string;
}

export interface ChartSpec {
  type: "chart";
  title?: string;
  kind: "line" | "bar" | "scatter";
  labels: (string | number)[];
  series: { label: string; data: number[]; points: [number, number][] }[];
  xLabel: string;
  yLabel: string;
}

export interface VectorsSpec {
  type: "vectors";
  title?: string;
  vectors: { x: number; y: number; from: [number, number]; label: string }[];
  range: number;
  /** Draw the sum of the vectors (tip to tail). */
  sum: boolean;
}

export interface DiagramSpec {
  type: "diagram";
  title?: string;
  nodes: { id: string; label: string }[];
  edges: { from: string; to: string; label: string }[];
  direction: "right" | "down";
}

export type VisualSpec = FunctionSpec | ChartSpec | VectorsSpec | DiagramSpec | SimSpec | ParametricSpec | GeometrySpec | ParticleSpec | GridSpec | FieldSpec | TrialsSpec | StepsSpec | CircuitSpec | MatrixSpec | ForcesSpec | SurfaceSpec | MoleculeSpec;
export type Normalized = { ok: true; spec: VisualSpec } | { ok: false; error: string };

type Loose = Record<string, unknown>;
const isObj = (v: unknown): v is Loose => typeof v === "object" && v !== null && !Array.isArray(v);
const str = (v: unknown, d = ""): string => (typeof v === "string" ? v : typeof v === "number" ? String(v) : d);
const range = (v: unknown): [number, number] | null => {
  if (!Array.isArray(v) || v.length !== 2) return null;
  const a = num(v[0]);
  const b = num(v[1]);
  return a !== null && b !== null && a !== b ? [Math.min(a, b), Math.max(a, b)] : null;
};
const pair = (v: unknown): [number, number] | null => {
  if (Array.isArray(v) && v.length === 2) {
    const a = num(v[0]);
    const b = num(v[1]);
    if (a !== null && b !== null) return [a, b];
  }
  if (isObj(v)) {
    const a = num(v.x);
    const b = num(v.y);
    if (a !== null && b !== null) return [a, b];
  }
  return null;
};

const LIMITS = { functions: 6, sliders: 4, points: 30, series: 6, values: 400, vectors: 12, nodes: 40, edges: 80 };

/** Read JSON text (or an object) into a strict spec, or say what's wrong. */
/** Every name `type` (or a fence's label) may take. */
export const VISUAL_TYPES = new Set([
  "function", "plot", "graph", "chart", "line", "bar", "scatter", "parametric", "curve", "polar",
  "geometry", "geometric", "circuit", "schematic", "steps", "algorithm", "stepbystep", "trials",
  "random", "experiment", "montecarlo", "field", "vectorfield", "slopefield", "electric", "grid",
  "cells", "automaton", "particles", "gas", "simulation", "sim", "simulate", "animation", "vectors",
  "vector", "diagram", "flow", "flowchart", "matrix", "transformation", "forces", "freebody", "surface", "3d", "space", "molecule",
]);

/**
 * Guess the type of a spec that left `type` out, from its keys. Models (cheap
 * ones especially) often drop it when the fence label already says it.
 */
export function inferType(raw: Loose): string {
  const has = (...k: string[]) => k.some((x) => raw[x] !== undefined);
  if (has("parts") && has("nodes")) return "circuit";
  if (has("matrix")) return "matrix";
  if (has("forces", "setup")) return "forces";
  if (has("z")) return "surface";
  if (has("smiles")) return "molecule";
  if (has("vars", "rules", "rates", "equations", "state")) return "simulation";
  if (has("curves")) return "parametric";
  if (has("charges", "fx", "u")) return "field";
  if (has("nodes") && has("edges") && !has("algorithm", "frames")) return "diagram";
  if (has("algorithm", "frames")) return "steps";
  if (has("vectors")) return "vectors";
  if (has("series", "labels")) return "chart";
  if (has("functions", "fns", "expr", "expressions")) return "function";
  if (has("shapes") && has("points")) return "geometry";
  return "";
}

const SUP: Record<string, string> = { "0": "⁰", "1": "¹", "2": "²", "3": "³", "4": "⁴", "5": "⁵", "6": "⁶", "7": "⁷", "8": "⁸", "9": "⁹", "-": "⁻" };

/** How a formula reads to a person: `2*x^2 - sqrt(x)` → `2x² − √(x)`. */
export function prettyExpr(expr: string): string {
  return expr
    .replace(/\*\*/g, "^")
    .replace(/\^\(?(-?\d+)\)?/g, (_, n: string) => [...n].map((c) => SUP[c]).join(""))
    .replace(/(\d)\s*\*\s*(?=[a-zA-Z(])/g, "$1")
    .replace(/\s*\*\s*/g, "·")
    .replace(/\bsqrt\(/g, "√(")
    .replace(/\bpi\b/g, "π")
    .replace(/ - /g, " − ");
}

export function normalize(input: string | unknown, hint = ""): Normalized {
  let raw: unknown = input;
  if (typeof input === "string") {
    try {
      raw = readLoose(input).value;
    } catch (e) {
      return { ok: false, error: `This isn't valid JSON: ${(e as Error).message}` };
    }
  }
  if (!isObj(raw)) return { ok: false, error: "A visual is a JSON object, like {\"type\": \"function\", \"functions\": [\"x^2\"]}" };
  const given = str(raw.type).toLowerCase();
  const h = hint.toLowerCase();
  const type = given || (VISUAL_TYPES.has(h) && h !== "graph" && h !== "plot" ? h : "") || inferType(raw) || (h === "graph" || h === "plot" ? "function" : "");
  const title = str(raw.title) || undefined;
  try {
    switch (type) {
      case "function":
      case "plot":
      case "graph":
        return { ok: true, spec: flatOrNot(raw, title) };
      case "molecule":
        return { ok: true, spec: normalizeMolecule(raw, title) };
      case "surface":
      case "3d":
      case "space":
        return { ok: true, spec: normalizeSurface(raw, title, sliders(raw)) };
      case "chart":
      case "line":
      case "bar":
      case "scatter":
        return { ok: true, spec: chart(raw, title, type) };
      case "parametric":
      case "curve":
        return { ok: true, spec: normalizeParametric(raw, title, false) };
      case "polar":
        return { ok: true, spec: normalizeParametric(raw, title, true) };
      case "geometry":
      case "geometric":
        return { ok: true, spec: normalizeGeometry(raw, title) };
      case "circuit":
      case "schematic":
        return { ok: true, spec: normalizeCircuit(raw, title) };
      case "steps":
      case "algorithm":
      case "stepbystep":
        return { ok: true, spec: normalizeSteps(raw, title) };
      case "trials":
      case "random":
      case "experiment":
      case "montecarlo":
        return { ok: true, spec: normalizeTrials(raw, title) };
      case "field":
      case "vectorfield":
      case "slopefield":
      case "electric":
        return { ok: true, spec: normalizeField(raw, title) };
      case "grid":
      case "cells":
      case "automaton":
        return { ok: true, spec: normalizeGrid(raw, title) };
      case "particles":
      case "gas":
        return { ok: true, spec: normalizeParticles(raw, title) };
      case "simulation":
      case "sim":
      case "simulate":
      case "animation":
        return { ok: true, spec: normalizeSim(raw, title) };
      case "forces":
      case "freebody":
        return { ok: true, spec: normalizeForces(raw, title) };
      case "matrix":
      case "transformation":
        return { ok: true, spec: normalizeMatrix(raw, title) };
      case "vectors":
      case "vector":
        return { ok: true, spec: vectors(raw, title) };
      case "diagram":
      case "flow":
      case "flowchart":
        return { ok: true, spec: diagram(raw, title) };
      default:
        return { ok: false, error: `Unknown visual type "${type}". Use "function", "chart", "vectors", "diagram", "simulation", "parametric", "polar", "geometry", "particles", "grid", "field", "trials", "steps", "circuit", "matrix", "forces", "surface" or "molecule".` };
    }
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

/** A formula in x and y is often sent as a flat graph: it is a surface. */
function flatOrNot(raw: Loose, title?: string): FunctionSpec | SurfaceSpec {
  try {
    return fn(raw, title);
  } catch (e) {
    if (/Unknown name "y"/.test((e as Error).message)) {
      try {
        // The y range meant heights there, not the other way along the floor.
        return normalizeSurface({ ...raw, y: undefined, yRange: undefined }, title, sliders(raw));
      } catch {
        // Not that either: what was wrong first is the thing to say.
      }
    }
    throw e;
  }
}

function sliders(raw: Loose): Slider[] {
  return (Array.isArray(raw.sliders) ? raw.sliders : Array.isArray(raw.params) ? raw.params : [])
    .slice(0, LIMITS.sliders)
    .filter(isObj)
    .map((s) => {
      const name = str(s.name);
      const min = num(s.min) ?? 0;
      const max = num(s.max) ?? 1;
      const lo = Math.min(min, max);
      const hi = Math.max(min, max) === lo ? lo + 1 : Math.max(min, max);
      const value = Math.min(hi, Math.max(lo, num(s.value) ?? (lo + hi) / 2));
      return { name, min: lo, max: hi, value, step: num(s.step) ?? (hi - lo) / 100, label: str(s.label, name) };
    });
}

function fn(raw: Loose, title?: string): FunctionSpec {
  const variable = /^[a-z]$/.test(str(raw.variable)) ? str(raw.variable) : "x";
  const knobs = sliders(raw);
  const names = knobs.map((s) => s.name);
  const list = raw.functions ?? raw.fns ?? raw.expr ?? raw.expressions ?? raw.f;
  const items = (Array.isArray(list) ? list : list !== undefined ? [list] : []).slice(0, LIMITS.functions);
  if (items.length === 0) throw new Error('A function visual needs "functions", e.g. ["x^2", "2x"]');
  const functions = items.map((it, i) => {
    const expr = isObj(it) ? str(it.expr ?? it.f ?? it.fn) : str(it);
    let f;
    try {
      f = parseExprWith(expr, variable, names);
    } catch (e) {
      throw new Error(`Can't read "${expr}": ${(e as Error).message}`);
    }
    const label = isObj(it) && it.label !== undefined ? str(it.label) : items.length > 1 || i > 0 ? `y = ${prettyExpr(expr)}` : "";
    return { expr, label, f };
  });
  const x = range(raw.x ?? raw.xRange ?? raw.domain) ?? [-5, 5];
  const points = (Array.isArray(raw.points) ? raw.points : []).slice(0, LIMITS.points).flatMap((p) => {
    if (isObj(p)) {
      const px = num(p.x);
      return px === null ? [] : [{ x: px, y: num(p.y), label: str(p.label) }];
    }
    const xy = pair(p);
    return xy ? [{ x: xy[0], y: xy[1], label: "" }] : [];
  });
  const tangent = num(raw.tangent ?? raw.tangentAt);
  const shade = range(raw.shade ?? raw.area ?? raw.integral);
  return {
    type: "function",
    title,
    variable,
    functions,
    x,
    y: range(raw.y ?? raw.yRange),
    points,
    tangent: tangent === null ? null : Math.min(x[1], Math.max(x[0], tangent)),
    shade,
    sliders: knobs,
    xLabel: str(raw.xLabel, variable),
    yLabel: str(raw.yLabel, "y"),
  };
}

function chart(raw: Loose, title: string | undefined, type: string): ChartSpec {
  const kindRaw = str(raw.kind ?? raw.chart, type === "chart" ? "line" : type).toLowerCase();
  const kind: ChartSpec["kind"] = kindRaw === "bar" || kindRaw === "scatter" ? kindRaw : "line";
  const rawSeries = Array.isArray(raw.series) ? raw.series : raw.data !== undefined ? [{ label: str(raw.label), data: raw.data }] : [];
  const series = rawSeries.slice(0, LIMITS.series).flatMap((s, i) => {
    if (!isObj(s)) return [];
    const label = str(s.label ?? s.name, rawSeries.length > 1 ? `Series ${i + 1}` : "");
    const values = Array.isArray(s.data) ? s.data.slice(0, LIMITS.values) : Array.isArray(s.values) ? s.values.slice(0, LIMITS.values) : [];
    const pts = (Array.isArray(s.points) ? s.points : values).map(pair).filter((p): p is [number, number] => p !== null);
    const data = values.map((v) => num(v)).filter((v): v is number => v !== null);
    return [{ label, data: pts.length && kind === "scatter" ? [] : data, points: pts }];
  });
  if (series.length === 0 || series.every((s) => s.data.length === 0 && s.points.length === 0))
    throw new Error('A chart needs "series": [{"label": "…", "data": [1, 2, 3]}] (or "points": [[x, y], …] for scatter)');
  const n = Math.max(...series.map((s) => s.data.length));
  const labels = Array.isArray(raw.labels ?? raw.x) ? ((raw.labels ?? raw.x) as unknown[]).slice(0, n).map((l) => (typeof l === "number" ? l : str(l))) : [];
  while (labels.length < n) labels.push(labels.length + 1);
  return { type: "chart", title, kind, labels, series, xLabel: str(raw.xLabel), yLabel: str(raw.yLabel) };
}

function vectors(raw: Loose, title?: string): VectorsSpec {
  const list = (Array.isArray(raw.vectors) ? raw.vectors : []).slice(0, LIMITS.vectors);
  const vs = list.flatMap((v, i) => {
    const xy = pair(isObj(v) ? [v.x, v.y] : v);
    if (!xy) return [];
    const from = (isObj(v) && pair(v.from)) || ([0, 0] as [number, number]);
    return [{ x: xy[0], y: xy[1], from, label: isObj(v) ? str(v.label, String.fromCharCode(97 + i)) : String.fromCharCode(97 + i) }];
  });
  if (vs.length === 0) throw new Error('A vectors visual needs "vectors": [{"x": 3, "y": 1, "label": "a"}]');
  let reach = 1;
  for (const v of vs) reach = Math.max(reach, Math.abs(v.from[0]), Math.abs(v.from[1]), Math.abs(v.from[0] + v.x), Math.abs(v.from[1] + v.y));
  if (raw.sum) {
    const sx = vs.reduce((s, v) => s + v.x, 0);
    const sy = vs.reduce((s, v) => s + v.y, 0);
    reach = Math.max(reach, Math.abs(sx), Math.abs(sy));
  }
  return { type: "vectors", title, vectors: vs, range: num(raw.range) ?? Math.ceil(reach * 1.25), sum: !!raw.sum };
}

function diagram(raw: Loose, title?: string): DiagramSpec {
  const nodes = new Map<string, string>();
  for (const n of (Array.isArray(raw.nodes) ? raw.nodes : []).slice(0, LIMITS.nodes)) {
    if (isObj(n)) {
      const id = str(n.id ?? n.label);
      if (id) nodes.set(id, str(n.label, id));
    } else if (typeof n === "string") nodes.set(n, n);
  }
  const edges: DiagramSpec["edges"] = [];
  for (const e of (Array.isArray(raw.edges) ? raw.edges : []).slice(0, LIMITS.edges)) {
    const from = Array.isArray(e) ? str(e[0]) : isObj(e) ? str(e.from ?? e.source) : "";
    const to = Array.isArray(e) ? str(e[1]) : isObj(e) ? str(e.to ?? e.target) : "";
    if (!from || !to) continue;
    for (const id of [from, to]) if (!nodes.has(id) && nodes.size < LIMITS.nodes) nodes.set(id, id);
    if (nodes.has(from) && nodes.has(to)) edges.push({ from, to, label: Array.isArray(e) ? str(e[2]) : isObj(e) ? str(e.label) : "" });
  }
  if (nodes.size === 0) throw new Error('A diagram needs "nodes" and/or "edges": [["Atom", "Molecule"], …]');
  const dir = str(raw.direction).toLowerCase();
  return {
    type: "diagram",
    title,
    nodes: [...nodes].map(([id, label]) => ({ id, label })),
    edges,
    direction: dir === "down" || dir === "tb" || dir === "vertical" ? "down" : "right",
  };
}

/** Round tick steps (1, 2, 5 × 10^n) covering [lo, hi] in about `count` steps. */
export function niceTicks(lo: number, hi: number, count = 6): number[] {
  if (!(hi > lo)) return [lo];
  const raw = (hi - lo) / count;
  const mag = Math.pow(10, Math.floor(Math.log10(raw)));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw) ?? 10 * mag;
  const out: number[] = [];
  for (let v = Math.ceil(lo / step) * step; v <= hi + step * 1e-9; v += step) out.push(Math.abs(v) < step * 1e-9 ? 0 : +v.toPrecision(12));
  return out;
}

/**
 * Layered layout for a diagram: each node's layer is its longest path from a
 * source (cycles broken by visit order), and nodes in a layer are ordered by
 * the average position of what points at them, so edges cross less.
 */
export function layoutDiagram(spec: DiagramSpec): { layer: Map<string, number>; order: Map<string, number>; layers: string[][] } {
  const ids = spec.nodes.map((n) => n.id);
  const preds = new Map<string, string[]>(ids.map((id) => [id, []]));
  for (const e of spec.edges) if (e.from !== e.to) preds.get(e.to)!.push(e.from);
  const layer = new Map<string, number>();
  const visiting = new Set<string>();
  const depth = (id: string): number => {
    if (layer.has(id)) return layer.get(id)!;
    if (visiting.has(id)) return 0;
    visiting.add(id);
    const d = Math.max(-1, ...preds.get(id)!.map(depth)) + 1;
    visiting.delete(id);
    layer.set(id, d);
    return d;
  };
  ids.forEach(depth);
  const layers: string[][] = [];
  for (const id of ids) (layers[layer.get(id)!] ??= []).push(id);
  const order = new Map<string, number>();
  layers.forEach((l, i) => {
    if (i > 0)
      l.sort((a, b) => {
        const avg = (id: string) => {
          const ps = preds.get(id)!.filter((p) => order.has(p));
          return ps.length ? ps.reduce((s, p) => s + order.get(p)!, 0) / ps.length : Infinity;
        };
        return avg(a) - avg(b);
      });
    l.forEach((id, j) => order.set(id, j));
  });
  return { layer, order, layers: layers.filter(Boolean) };
}

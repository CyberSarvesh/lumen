// Circuits that solve themselves. Describe the parts and where they connect;
// the engine works out every voltage and current (nodal analysis), lights the
// bulbs, and lets capacitors charge over time.
//
// Spec (JSON, "type": "circuit"):
//   nodes  { name: [x, y] }                      where each junction sits (optional)
//   parts  [{kind, id?, a, b, ...}]              battery (v), resistor (r), bulb (r, watts),
//                                                 switch (closed), capacitor (c, v0), wire
//                                                 (every loop must be closed with parts or wires)
//   ground "d"                                   the 0 volt node (default: a battery's - side)
//   params [{name, min, max, value}]             sliders; any number can be an expression of them
// A battery's + terminal is its "a" end.

import { parseExprWith } from "./expr";

export type PartKind = "battery" | "resistor" | "bulb" | "switch" | "capacitor" | "wire";
type Fn = (env: Record<string, number>) => number;

export interface Part {
  kind: PartKind;
  id: string;
  a: string;
  b: string;
  value: Fn | null; // volts, ohms or farads
  extra: Fn | null; // bulb: rated watts; capacitor: starting volts
  closed: boolean;
}
export interface CircuitSpec {
  type: "circuit";
  title?: string;
  nodes: string[];
  pos: Record<string, [number, number]> | null;
  parts: Part[];
  ground: string;
  params: { name: string; min: number; max: number; value: number; step: number; label: string }[];
  dt: number;
  rate: number;
}

type Loose = Record<string, unknown>;
const isObj = (v: unknown): v is Loose => typeof v === "object" && v !== null && !Array.isArray(v);
const num = (v: unknown): number | null => (typeof v === "number" && isFinite(v) ? v : typeof v === "string" && v.trim() !== "" && isFinite(Number(v)) ? Number(v) : null);
const str = (v: unknown, d = ""): string => (typeof v === "string" ? v : typeof v === "number" ? String(v) : d);

export const CIRCUIT_LIMITS = { parts: 24, nodes: 20, params: 5 };
const KIND: Record<string, PartKind> = { battery: "battery", cell: "battery", source: "battery", supply: "battery", resistor: "resistor", r: "resistor", bulb: "bulb", lamp: "bulb", light: "bulb", switch: "switch", capacitor: "capacitor", cap: "capacitor", wire: "wire", link: "wire" };
const UNIT: Record<PartKind, string> = { battery: "V", resistor: "Ω", bulb: "Ω", switch: "", capacitor: "F", wire: "" };
export const unitOf = (k: PartKind) => UNIT[k];

export function normalizeCircuit(raw: Loose, title?: string): CircuitSpec {
  const params = (Array.isArray(raw.params) ? raw.params : Array.isArray(raw.sliders) ? raw.sliders : []).slice(0, CIRCUIT_LIMITS.params).filter(isObj).map((s) => {
    const name = str(s.name);
    const min = num(s.min) ?? 0;
    const max = num(s.max) ?? 1;
    const lo = Math.min(min, max);
    const hi = Math.max(min, max) === lo ? lo + 1 : Math.max(min, max);
    return { name, min: lo, max: hi, value: Math.min(hi, Math.max(lo, num(s.value) ?? (lo + hi) / 2)), step: num(s.step) ?? (hi - lo) / 100, label: str(s.label, name) };
  });
  const names = params.map((p) => p.name);
  const compile = (v: unknown, what: string): Fn | null => {
    if (v === undefined || v === null || v === "") return null;
    const n = num(v);
    if (n !== null) return () => n;
    try {
      const f = parseExprWith(str(v), "t", names);
      return (env) => f(0, env);
    } catch (e) {
      throw new Error(`Can't read ${what} "${str(v)}": ${(e as Error).message}`);
    }
  };

  const nodes: string[] = [];
  const addNode = (id: string) => {
    if (!id) return;
    if (!nodes.includes(id)) {
      if (nodes.length >= CIRCUIT_LIMITS.nodes) throw new Error(`Too many junctions (the most is ${CIRCUIT_LIMITS.nodes})`);
      nodes.push(id);
    }
  };
  let pos: CircuitSpec["pos"] = null;
  if (isObj(raw.nodes)) {
    pos = {};
    for (const [id, p] of Object.entries(raw.nodes)) {
      const x = Array.isArray(p) ? num(p[0]) : null;
      const y = Array.isArray(p) ? num(p[1]) : null;
      if (x !== null && y !== null) {
        addNode(id);
        pos[id] = [x, y];
      }
    }
  }
  const partsIn = Array.isArray(raw.parts) ? raw.parts : Array.isArray(raw.components) ? raw.components : [];
  if (partsIn.length === 0) throw new Error('A circuit needs "parts": [{"kind": "battery", "a": "top", "b": "bottom", "v": 9}, …]');
  const used = new Set<string>();
  const parts: Part[] = partsIn.slice(0, CIRCUIT_LIMITS.parts).filter(isObj).map((p, i) => {
    const kind = KIND[str(p.kind ?? p.type).toLowerCase()];
    if (!kind) throw new Error(`Unknown part "${str(p.kind ?? p.type)}". Use battery, resistor, bulb, switch, capacitor or wire.`);
    const a = str(p.a ?? p.from);
    const b = str(p.b ?? p.to);
    if (!a || !b) throw new Error(`Part ${i + 1} (${kind}) needs two ends, "a" and "b"`);
    if (a === b) throw new Error(`Part ${i + 1} (${kind}) has both ends on "${a}"`);
    addNode(a);
    addNode(b);
    let id = str(p.id ?? p.name ?? p.label);
    if (!id) id = `${kind === "battery" ? "B" : kind === "resistor" ? "R" : kind === "bulb" ? "L" : kind === "switch" ? "S" : kind === "wire" ? "W" : "C"}${partsIn.filter((q, j) => j < i && isObj(q) && KIND[str(q.kind ?? q.type).toLowerCase()] === kind).length + 1}`;
    if (used.has(id)) throw new Error(`Two parts are both called "${id}"`);
    used.add(id);
    const valueKey = kind === "battery" ? p.v ?? p.volts ?? p.value : kind === "capacitor" ? p.c ?? p.farads ?? p.value : p.r ?? p.ohms ?? p.value;
    const value = compile(valueKey, `the ${kind} value`);
    if (kind !== "switch" && kind !== "wire" && value === null) throw new Error(`The ${kind} ${id} needs a value (${kind === "battery" ? '"v"' : kind === "capacitor" ? '"c"' : '"r"'})`);
    return { kind, id, a, b, value, extra: compile(kind === "bulb" ? p.watts ?? p.rated : p.v0 ?? p.start, "a part setting"), closed: p.closed !== false && p.open !== true };
  });
  const ground = str(raw.ground, "");
  if (ground && !nodes.includes(ground)) throw new Error(`The ground "${ground}" isn't a junction in the circuit`);
  const firstBattery = parts.find((p) => p.kind === "battery");
  return {
    type: "circuit",
    title,
    nodes,
    pos: pos && Object.keys(pos).length === nodes.length ? pos : null,
    parts,
    ground: ground || firstBattery?.b || nodes[0],
    params,
    dt: Math.min(0.1, Math.max(1e-4, num(raw.dt) ?? 0.01)),
    rate: Math.max(0.01, num(raw.rate ?? raw.speed) ?? 1),
  };
}

export interface PartResult {
  /** Volts across the part, a minus b. */
  v: number;
  /** Amps flowing through it from a to b (for a battery: out of its + end into the circuit, as a negative of a→b through it). */
  i: number;
  /** Watts used by the part (negative for a battery that is supplying). */
  p: number;
  /** For a bulb: 0 (dark) to about 1 (full). */
  glow: number;
}
export interface Solution {
  volts: Record<string, number>;
  parts: Record<string, PartResult>;
}

const GMIN = 1e-12;
const SWITCH_ON = 1e3; // siemens: a closed switch is a tiny resistor

export class Circuit {
  params: Record<string, number> = {};
  closed: Record<string, boolean> = {};
  capV: Record<string, number> = {};
  t = 0;
  constructor(public spec: CircuitSpec) {
    this.reset();
  }
  reset() {
    this.t = 0;
    for (const p of this.spec.params) this.params[p.name] = p.value;
    for (const p of this.spec.parts) {
      this.closed[p.id] = p.closed;
      if (p.kind === "capacitor") this.capV[p.id] = p.extra ? p.extra(this.params) : 0;
    }
  }
  hasCapacitor() {
    return this.spec.parts.some((p) => p.kind === "capacitor");
  }
  private val(p: Part): number {
    return p.value ? p.value(this.params) : 0;
  }

  /** Work out every voltage and current right now. `dt` sets how fast capacitors respond (0 = treat them as open). */
  solve(dt = this.spec.dt): Solution {
    const { spec } = this;
    const idx = new Map<string, number>();
    spec.nodes.filter((n) => n !== spec.ground).forEach((n) => idx.set(n, idx.size));
    const batteries = spec.parts.filter((p) => p.kind === "battery");
    const n = idx.size;
    const size = n + batteries.length;
    const A = Array.from({ length: size }, () => new Array<number>(size).fill(0));
    const z = new Array<number>(size).fill(0);
    const stampG = (a: string, b: string, g: number) => {
      const i = idx.get(a);
      const j = idx.get(b);
      if (i !== undefined) A[i][i] += g;
      if (j !== undefined) A[j][j] += g;
      if (i !== undefined && j !== undefined) (A[i][j] -= g), (A[j][i] -= g);
    };
    for (let k = 0; k < n; k++) A[k][k] += GMIN;
    batteries.forEach((p, k) => {
      const row = n + k;
      const i = idx.get(p.a);
      const j = idx.get(p.b);
      if (i !== undefined) (A[i][row] += 1), (A[row][i] += 1);
      if (j !== undefined) (A[j][row] -= 1), (A[row][j] -= 1);
      z[row] = this.val(p);
    });
    for (const p of spec.parts) {
      if (p.kind === "resistor" || p.kind === "bulb") {
        const r = this.val(p);
        if (!(r > 0)) throw new Error(`${p.id} needs a resistance above 0 (it is ${r})`);
        stampG(p.a, p.b, 1 / r);
      } else if (p.kind === "switch") {
        stampG(p.a, p.b, this.closed[p.id] ? SWITCH_ON : GMIN);
      } else if (p.kind === "wire") {
        stampG(p.a, p.b, SWITCH_ON);
      } else if (p.kind === "capacitor" && dt > 0) {
        const c = this.val(p);
        if (!(c > 0)) throw new Error(`${p.id} needs a capacitance above 0 (it is ${c})`);
        const g = c / dt;
        stampG(p.a, p.b, g);
        const i = idx.get(p.a);
        const j = idx.get(p.b);
        if (i !== undefined) z[i] += g * this.capV[p.id];
        if (j !== undefined) z[j] -= g * this.capV[p.id];
      }
    }
    const x = gauss(A, z);
    const volts: Record<string, number> = { [spec.ground]: 0 };
    for (const [id, i] of idx) volts[id] = x[i];
    const parts: Record<string, PartResult> = {};
    const maxV = Math.max(0, ...batteries.map((b) => Math.abs(this.val(b))));
    for (const p of spec.parts) {
      const v = volts[p.a] - volts[p.b];
      let i = 0;
      if (p.kind === "resistor" || p.kind === "bulb") i = v / this.val(p);
      else if (p.kind === "switch") i = v * (this.closed[p.id] ? SWITCH_ON : GMIN);
      else if (p.kind === "wire") i = v * SWITCH_ON;
      else if (p.kind === "capacitor") i = dt > 0 ? (this.val(p) / dt) * (v - this.capV[p.id]) : 0;
      else {
        // the unknown is the current through the battery from its + end to its - end inside it; flip so it reads as "supplying"
        i = -x[n + batteries.indexOf(p)];
      }
      const power = p.kind === "battery" ? -v * i : v * i;
      let glow = 0;
      if (p.kind === "bulb") {
        const rated = p.extra ? p.extra(this.params) : maxV > 0 ? (maxV * maxV) / this.val(p) : 1;
        glow = rated > 0 ? Math.min(1.25, power / rated) : 0;
      }
      parts[p.id] = { v, i, p: power, glow };
    }
    return { volts, parts };
  }

  /** Advance time: capacitors charge or discharge. */
  step(dt = this.spec.dt) {
    if (!this.hasCapacitor()) {
      this.t += dt;
      return;
    }
    const s = this.solve(dt);
    for (const p of this.spec.parts) if (p.kind === "capacitor") this.capV[p.id] = s.parts[p.id].v;
    this.t += dt;
  }
}

/** Solve A x = z by Gaussian elimination with partial pivoting. */
function gauss(A: number[][], z: number[]): number[] {
  const n = z.length;
  const M = A.map((row, i) => [...row, z[i]]);
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
    if (Math.abs(M[p][c]) < 1e-18) throw new Error("This circuit can't be solved: two batteries may be wired directly in parallel, or a battery is shorted");
    [M[c], M[p]] = [M[p], M[c]];
    for (let r = c + 1; r < n; r++) {
      const f = M[r][c] / M[c][c];
      if (f) for (let k = c; k <= n; k++) M[r][k] -= f * M[c][k];
    }
  }
  const x = new Array<number>(n).fill(0);
  for (let r = n - 1; r >= 0; r--) {
    let s = M[r][n];
    for (let k = r + 1; k < n; k++) s -= M[r][k] * x[k];
    x[r] = s / M[r][r];
  }
  return x;
}

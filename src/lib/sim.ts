// A general simulation: the tutor (or you) describe a small world as numbers
// that change over time (rules written as equations), and shapes drawn from
// those numbers. One engine runs them all (a thrown ball, a pendulum, a
// spring, predator and prey, a decaying reaction, a circuit) with no code
// from the text ever being evaluated: every equation goes through the safe
// maths parser in expr.ts.
//
// Spec (JSON, inside a ```visual block with "type": "simulation"):
//   vars     { name: start }          what changes; start is a number or expression of params
//   rules    { name: "rate" }         d(name)/dt as an expression of vars, params and t
//   params   [{name,min,max,value}]   sliders
//   derived  { name: "expr" }         extra numbers worked out from the above (energy, speed…)
//   walls    [{var,min?,max?,vel,bounce}]  a surface the number bounces off
//   draw     [{shape: circle|line|arrow|spring|rect|text, …}]
//   plot     ["x","vx"]              expressions graphed against time
//   view     {x:[a,b], y:[a,b]}      the window onto the world

import { parseExprWith, type Params } from "./expr";

export interface SimParam {
  name: string;
  min: number;
  max: number;
  value: number;
  step: number;
  label: string;
}
type Fn = (env: Params) => number;

export type ShapeKind = "circle" | "line" | "arrow" | "spring" | "rect" | "text";
export interface SimShape {
  kind: ShapeKind;
  /** Numeric fields by name (x, y, r, x1, y1, x2, y2, w, h, coils). */
  f: Record<string, Fn>;
  text: string;
  /** For a text shape: show the value of this expression after the text. */
  value: Fn | null;
  valueLabel: string;
  label: string;
  color: string;
  trail: boolean;
}
export interface SimWall {
  v: number; // index of the variable
  vel: number; // index of its velocity variable
  min: number | null;
  max: number | null;
  bounce: number;
}
export interface SimSpec {
  type: "simulation";
  title?: string;
  vars: { name: string; start: Fn; rate: Fn }[];
  derived: { name: string; f: Fn }[];
  params: SimParam[];
  walls: SimWall[];
  shapes: SimShape[];
  plot: { label: string; f: Fn }[];
  readouts: string[];
  stopWhen: Fn | null;
  dt: number;
  duration: number;
  view: { x: [number, number]; y: [number, number] };
  axes: boolean;
  /** Real seconds of simulated time per second on screen, at speed 1. */
  rate: number;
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

export const SIM_LIMITS = { vars: 12, derived: 12, params: 6, shapes: 40, plot: 4, steps: 400, totalSteps: 400000 };
const NAME = /^[a-zA-Z][a-zA-Z0-9]*$/;
const RESERVED = new Set(["e", "pi", "tau", "sin", "cos", "tan", "asin", "acos", "atan", "arcsin", "arccos", "arctan", "sinh", "cosh", "tanh", "exp", "ln", "log", "log10", "log2", "sqrt", "abs", "floor", "ceil", "round", "sign", "sigmoid", "relu"]);
const COLOR = /^(#[0-9a-f]{3,8}|blue|orange|teal|violet|gold|red|green|white|gray)$/i;

const SHAPE_FIELDS: Record<ShapeKind, string[]> = {
  circle: ["x", "y", "r"],
  line: ["x1", "y1", "x2", "y2"],
  arrow: ["x1", "y1", "x2", "y2"],
  spring: ["x1", "y1", "x2", "y2", "coils"],
  rect: ["x", "y", "w", "h"],
  text: ["x", "y"],
};
const SHAPE_DEFAULT: Record<string, number> = { r: 0.3, coils: 8, w: 1, h: 1 };
const KIND_ALIAS: Record<string, ShapeKind> = { ball: "circle", point: "circle", dot: "circle", circle: "circle", line: "line", rod: "line", arrow: "arrow", vector: "arrow", spring: "spring", rect: "rect", box: "rect", block: "rect", text: "text", label: "text" };

/** Read a simulation description into a strict spec, or throw a readable Error. */
export function normalizeSim(raw: Loose, title?: string): SimSpec {
  const paramsIn = (Array.isArray(raw.params) ? raw.params : Array.isArray(raw.sliders) ? raw.sliders : []).slice(0, SIM_LIMITS.params).filter(isObj);
  const params: SimParam[] = paramsIn.map((s) => {
    const name = str(s.name);
    const min = num(s.min) ?? 0;
    const max = num(s.max) ?? 1;
    const lo = Math.min(min, max);
    const hi = Math.max(min, max) === lo ? lo + 1 : Math.max(min, max);
    return { name, min: lo, max: hi, value: Math.min(hi, Math.max(lo, num(s.value) ?? (lo + hi) / 2)), step: num(s.step) ?? (hi - lo) / 100, label: str(s.label, name) };
  });

  const varsIn = isObj(raw.vars) ? raw.vars : isObj(raw.state) ? raw.state : {};
  const rulesIn = isObj(raw.rules) ? raw.rules : isObj(raw.rates) ? raw.rates : isObj(raw.equations) ? raw.equations : {};
  const varNames = Object.keys(varsIn).slice(0, SIM_LIMITS.vars);
  const derivedIn = isObj(raw.derived) ? raw.derived : {};
  const derivedNames = Object.keys(derivedIn).slice(0, SIM_LIMITS.derived);
  const all = [...params.map((p) => p.name), ...varNames, ...derivedNames];
  for (const n of all) if (!NAME.test(n) || n === "t") throw new Error(`"${n}" can't be a name here (use letters and digits, and not "t", which is time)`);
  for (const n of all)
    if (RESERVED.has(n.toLowerCase())) throw new Error(`"${n}" is a maths word (a function or constant). Pick another name, e.g. "${n}1" or a longer one.`);
  if (new Set(all).size !== all.length) throw new Error("Each name in params, vars and derived must be different");
  if (varNames.length === 0) throw new Error('A simulation needs "vars", e.g. {"x": 0, "v": 1}');

  const compile = (src: string, what: string): Fn => {
    let f;
    try {
      f = parseExprWith(src, "t", all);
    } catch (e) {
      throw new Error(`Can't read ${what} "${src}": ${(e as Error).message}`);
    }
    return (env) => f(env.t, env);
  };
  const compileNum = (v: unknown, what: string, d?: number): Fn => {
    if (typeof v === "number" && isFinite(v)) return () => v;
    const s = str(v);
    if (s === "" && d !== undefined) return () => d;
    return compile(s, what);
  };

  const vars = varNames.map((name) => ({ name, start: compileNum(varsIn[name], `the start of ${name}`), rate: compileNum(rulesIn[name], `the rule for ${name}`, 0) }));
  for (const k of Object.keys(rulesIn)) if (!varNames.includes(k)) throw new Error(`There is a rule for "${k}" but no var called "${k}"`);
  const derived = derivedNames.map((name) => ({ name, f: compile(str(derivedIn[name]), `"${name}"`) }));

  const idx = (n: string) => {
    const i = varNames.indexOf(n);
    if (i < 0) throw new Error(`"${n}" isn't one of the vars`);
    return i;
  };
  const walls: SimWall[] = (Array.isArray(raw.walls) ? raw.walls : []).slice(0, 6).filter(isObj).map((w) => ({
    v: idx(str(w.var ?? w.of)),
    vel: idx(str(w.vel ?? w.velocity)),
    min: num(w.min ?? w.floor),
    max: num(w.max ?? w.ceiling),
    bounce: Math.min(1.2, Math.max(0, num(w.bounce ?? w.keep) ?? 1)),
  }));

  const shapes: SimShape[] = (Array.isArray(raw.draw) ? raw.draw : Array.isArray(raw.shapes) ? raw.shapes : []).slice(0, SIM_LIMITS.shapes).filter(isObj).map((s) => {
    const kind = KIND_ALIAS[str(s.shape ?? s.kind ?? s.type).toLowerCase()];
    if (!kind) throw new Error(`Unknown shape "${str(s.shape ?? s.kind)}". Use circle, line, arrow, spring, rect or text.`);
    const f: Record<string, Fn> = {};
    for (const key of SHAPE_FIELDS[kind]) {
      const src = s[key] ?? (key === "x" ? s.cx : key === "y" ? s.cy : undefined);
      f[key] = compileNum(src, `${kind} ${key}`, SHAPE_DEFAULT[key] ?? 0);
    }
    const color = str(s.color);
    return {
      kind,
      f,
      text: str(s.text ?? s.label),
      value: s.value !== undefined ? compile(str(s.value), "a text value") : null,
      valueLabel: str(s.text ?? ""),
      label: kind === "text" ? "" : str(s.label),
      color: COLOR.test(color) ? color.toLowerCase() : "",
      trail: !!s.trail,
    };
  });

  const plotIn = raw.plot ?? raw.plots ?? raw.graph;
  const plot = (Array.isArray(plotIn) ? plotIn : plotIn !== undefined ? [plotIn] : []).slice(0, SIM_LIMITS.plot).map((p) => {
    const expr = isObj(p) ? str(p.y ?? p.expr) : str(p);
    return { label: isObj(p) && p.label !== undefined ? str(p.label) : expr, f: compile(expr, `the plot "${expr}"`) };
  });

  const stop = str(raw.stopWhen ?? raw.stop);
  const readouts = (Array.isArray(raw.readouts) ? raw.readouts : Array.isArray(raw.show) ? raw.show : []).map((r) => str(r)).filter((r) => all.includes(r)).slice(0, 6);
  const viewIn = isObj(raw.view) ? raw.view : {};
  const dt = Math.min(0.1, Math.max(1e-4, num(raw.dt) ?? 0.01));
  const duration = Math.min(600, Math.max(0.1, num(raw.duration) ?? 10));
  if (duration / dt > SIM_LIMITS.totalSteps) throw new Error("This would take too many steps: shorten the duration or raise dt");
  return {
    type: "simulation",
    title,
    vars,
    derived,
    params,
    walls,
    shapes,
    plot,
    readouts,
    stopWhen: stop ? compile(stop, "stopWhen") : null,
    dt,
    duration,
    view: { x: range2(viewIn.x ?? raw.x, [-10, 10]), y: range2(viewIn.y ?? raw.y, [-10, 10]) },
    axes: !!raw.axes,
    rate: Math.max(0.05, num(raw.rate ?? raw.speed) ?? 1),
  };
}

/** A running simulation: fixed-step RK4 over the variables. */
export class Sim {
  t = 0;
  y: number[] = [];
  done = false;
  error = "";
  private env: Params = {};
  constructor(public spec: SimSpec, public params: Params) {
    this.reset();
  }

  reset() {
    this.t = 0;
    this.done = false;
    this.error = "";
    const env: Params = { ...this.params, t: 0 };
    this.y = this.spec.vars.map((v) => {
      const val = v.start(env);
      env[v.name] = val;
      return val;
    });
    this.check();
  }

  /** Does changing this parameter change a starting value? (then restart) */
  affectsStart(name: string, value: number): boolean {
    const a: Params = { ...this.params, t: 0 };
    const b: Params = { ...this.params, [name]: value, t: 0 };
    return this.spec.vars.some((v) => {
      const x = v.start(a);
      const y = v.start(b);
      a[v.name] = x;
      b[v.name] = y;
      return x !== y;
    });
  }

  /** All numbers now: params, time, vars, derived. */
  values(): Params {
    const env = this.env;
    Object.assign(env, this.params);
    env.t = this.t;
    this.spec.vars.forEach((v, i) => (env[v.name] = this.y[i]));
    for (const d of this.spec.derived) env[d.name] = d.f(env);
    return env;
  }

  private rates(y: number[], t: number, out: number[]) {
    const env = this.env;
    Object.assign(env, this.params);
    env.t = t;
    this.spec.vars.forEach((v, i) => (env[v.name] = y[i]));
    for (const d of this.spec.derived) env[d.name] = d.f(env);
    this.spec.vars.forEach((v, i) => (out[i] = v.rate(env)));
  }

  private check() {
    if (this.y.some((v) => !isFinite(v) || Math.abs(v) > 1e12)) {
      this.error = "The numbers grew without limit. Try a smaller step (dt) or gentler rules.";
      this.done = true;
    }
  }

  /** Advance by one step of size h. */
  step(h: number) {
    if (this.done) return;
    const n = this.y.length;
    const k1 = new Array<number>(n);
    const k2 = new Array<number>(n);
    const k3 = new Array<number>(n);
    const k4 = new Array<number>(n);
    const tmp = new Array<number>(n);
    this.rates(this.y, this.t, k1);
    for (let i = 0; i < n; i++) tmp[i] = this.y[i] + (h / 2) * k1[i];
    this.rates(tmp, this.t + h / 2, k2);
    for (let i = 0; i < n; i++) tmp[i] = this.y[i] + (h / 2) * k2[i];
    this.rates(tmp, this.t + h / 2, k3);
    for (let i = 0; i < n; i++) tmp[i] = this.y[i] + h * k3[i];
    this.rates(tmp, this.t + h, k4);
    for (let i = 0; i < n; i++) this.y[i] += (h / 6) * (k1[i] + 2 * k2[i] + 2 * k3[i] + k4[i]);
    this.t += h;
    for (const w of this.spec.walls) {
      if (w.min !== null && this.y[w.v] < w.min) {
        this.y[w.v] = w.min + (w.min - this.y[w.v]) * w.bounce;
        if (this.y[w.vel] < 0) this.y[w.vel] = -this.y[w.vel] * w.bounce;
      }
      if (w.max !== null && this.y[w.v] > w.max) {
        this.y[w.v] = w.max - (this.y[w.v] - w.max) * w.bounce;
        if (this.y[w.vel] > 0) this.y[w.vel] = -this.y[w.vel] * w.bounce;
      }
    }
    this.check();
    if (this.t >= this.spec.duration - 1e-9) this.done = true;
    if (!this.done && this.spec.stopWhen && this.spec.stopWhen(this.values()) > 0) this.done = true;
  }

  /** Advance by `span` of simulated time using steps no bigger than dt. */
  advance(span: number) {
    const steps = Math.min(SIM_LIMITS.steps, Math.max(1, Math.ceil(span / this.spec.dt)));
    const h = span / steps;
    for (let i = 0; i < steps && !this.done; i++) this.step(h);
  }
}

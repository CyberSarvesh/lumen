// Random trials: run an experiment again and again and watch the pattern
// appear. Built-in experiments: coin, dice, mean (bell curve from averages),
// walk, birthday, monty (Monty Hall), pi (darts). Or "custom": your own
// expression of random numbers u, v, w (0 to 1) and z (bell-curve).

import { parseExprWith } from "./expr";
import { makeRng, normal, type Rng } from "./rng";

export type Experiment = "coin" | "dice" | "mean" | "walk" | "birthday" | "monty" | "pi" | "custom";
const ALIAS: Record<string, Experiment> = {
  coin: "coin", coins: "coin", flip: "coin", binomial: "coin",
  dice: "dice", die: "dice", roll: "dice",
  mean: "mean", average: "mean", clt: "mean", bell: "mean",
  walk: "walk", randomwalk: "walk",
  birthday: "birthday", birthdays: "birthday",
  monty: "monty", montyhall: "monty",
  pi: "pi", darts: "pi", montecarlo: "pi",
  custom: "custom",
};
const DEFAULTS: Record<Experiment, Record<string, [number, number, number]>> = {
  // [min, max, default]
  coin: { n: [1, 100, 10], p: [0, 1, 0.5] },
  dice: { n: [1, 8, 2], sides: [2, 20, 6] },
  mean: { n: [1, 50, 5] },
  walk: { n: [1, 200, 30] },
  birthday: { n: [2, 80, 23] },
  monty: {},
  pi: {},
  custom: {},
};

export interface TrialsSpec {
  type: "trials";
  title?: string;
  experiment: Experiment;
  values: Record<string, number>;
  sliders: { name: string; min: number; max: number; value: number; step: number; label: string }[];
  custom: ((u: number, env: Record<string, number>) => number) | null;
  customSrc: string;
  seed: number;
  rate: number;
}

type Loose = Record<string, unknown>;
const isObj = (v: unknown): v is Loose => typeof v === "object" && v !== null && !Array.isArray(v);
const num = (v: unknown): number | null => (typeof v === "number" && isFinite(v) ? v : typeof v === "string" && v.trim() !== "" && isFinite(Number(v)) ? Number(v) : null);
const str = (v: unknown, d = ""): string => (typeof v === "string" ? v : typeof v === "number" ? String(v) : d);

export function normalizeTrials(raw: Loose, title?: string): TrialsSpec {
  const experiment = ALIAS[str(raw.experiment ?? raw.kind ?? raw.model).toLowerCase().replace(/[\s_-]/g, "")];
  if (!experiment) throw new Error('A trials visual needs an "experiment": "coin", "dice", "mean", "walk", "birthday", "monty", "pi" or "custom"');
  const defs = DEFAULTS[experiment];
  const values: Record<string, number> = {};
  for (const [k, [lo, hi, d]] of Object.entries(defs)) values[k] = Math.round((Math.min(hi, Math.max(lo, num(raw[k]) ?? d)) * 1e6)) / 1e6;
  const sliders = (Array.isArray(raw.sliders) ? raw.sliders : []).slice(0, 3).filter(isObj).map((s) => {
    const name = str(s.name);
    const d = defs[name];
    if (!d) throw new Error(`The ${experiment} experiment has sliders ${Object.keys(defs).map((k) => `"${k}"`).join(", ") || "(none)"}, not "${name}"`);
    const min = Math.max(d[0], num(s.min) ?? d[0]);
    const max = Math.min(d[1], num(s.max) ?? d[1]);
    const lo = Math.min(min, max);
    const hi = Math.max(min, max) === lo ? lo + 1 : Math.max(min, max);
    values[name] = Math.min(hi, Math.max(lo, num(s.value) ?? values[name]));
    return { name, min: lo, max: hi, value: values[name], step: num(s.step) ?? (name === "p" ? 0.01 : 1), label: str(s.label, name) };
  });
  let custom: TrialsSpec["custom"] = null;
  const customSrc = str(raw.expr ?? raw.outcome);
  if (experiment === "custom") {
    if (!customSrc) throw new Error('A custom experiment needs "expr", e.g. "u + v" (u, v, w are random 0-1 numbers, z is a bell-curve number)');
    let f;
    try {
      f = parseExprWith(customSrc, "u", ["v", "w", "z"]);
    } catch (e) {
      throw new Error(`Can't read "${customSrc}": ${(e as Error).message}`);
    }
    custom = (u, env) => f(u, env);
  }
  return { type: "trials", title, experiment, values, sliders, custom, customSrc, seed: Math.round(num(raw.seed) ?? 5), rate: Math.max(1, num(raw.rate) ?? 20) };
}

const MAX_SAMPLES = 20000;

export class Trials {
  n = 0;
  values: Record<string, number>;
  /** discrete tally: outcome → count */
  tally = new Map<number, number>();
  /** continuous outcomes */
  samples: number[] = [];
  sum = 0;
  sumSq = 0;
  /** for pi: darts inside; for birthday: matches; for monty: wins when staying / switching */
  inside = 0;
  matches = 0;
  stayWins = 0;
  switchWins = 0;
  /** recent darts for drawing */
  darts: [number, number, boolean][] = [];
  private rng: Rng;

  constructor(public spec: TrialsSpec) {
    this.values = { ...spec.values };
    this.rng = makeRng(spec.seed);
  }

  get continuous() {
    return this.spec.experiment === "mean" || this.spec.experiment === "custom";
  }

  reset() {
    this.n = 0;
    this.tally.clear();
    this.samples = [];
    this.sum = this.sumSq = 0;
    this.inside = this.matches = this.stayWins = this.switchWins = 0;
    this.darts = [];
    this.rng = makeRng(this.spec.seed);
  }

  setValue(name: string, v: number) {
    this.values[name] = v;
    this.reset();
  }

  private one(): number {
    const r = this.rng;
    const v = this.values;
    switch (this.spec.experiment) {
      case "coin": {
        let h = 0;
        for (let i = 0; i < v.n; i++) if (r() < v.p) h++;
        return h;
      }
      case "dice": {
        let s = 0;
        for (let i = 0; i < v.n; i++) s += 1 + Math.floor(r() * v.sides);
        return s;
      }
      case "mean": {
        let s = 0;
        for (let i = 0; i < v.n; i++) s += r();
        return s / v.n;
      }
      case "walk": {
        let p = 0;
        for (let i = 0; i < v.n; i++) p += r() < 0.5 ? -1 : 1;
        return p;
      }
      case "birthday": {
        const seen = new Set<number>();
        for (let i = 0; i < v.n; i++) {
          const d = Math.floor(r() * 365);
          if (seen.has(d)) {
            this.matches++;
            return 1;
          }
          seen.add(d);
        }
        return 0;
      }
      case "monty": {
        const car = Math.floor(r() * 3);
        const pick = Math.floor(r() * 3);
        if (pick === car) this.stayWins++;
        else this.switchWins++;
        return pick === car ? 0 : 1;
      }
      case "pi": {
        const x = r();
        const y = r();
        const inside = x * x + y * y <= 1;
        if (inside) this.inside++;
        if (this.darts.length < 3000) this.darts.push([x, y, inside]);
        return inside ? 1 : 0;
      }
      case "custom": {
        const env = { v: r(), w: r(), z: normal(r) };
        return this.spec.custom!(r(), env);
      }
    }
  }

  run(k: number) {
    for (let i = 0; i < k; i++) {
      const x = this.one();
      if (!isFinite(x)) continue;
      this.n++;
      this.sum += x;
      this.sumSq += x * x;
      if (this.continuous) {
        if (this.samples.length < MAX_SAMPLES) this.samples.push(x);
      } else this.tally.set(x, (this.tally.get(x) ?? 0) + 1);
    }
  }

  mean() {
    return this.n ? this.sum / this.n : 0;
  }
  std() {
    if (this.n < 2) return 0;
    const m = this.mean();
    return Math.sqrt(Math.max(0, this.sumSq / this.n - m * m));
  }

  /** The exact answer, to compare with: discrete pmf, a bell curve, or a single number. */
  theory(): { kind: "pmf"; p: Map<number, number> } | { kind: "normal"; mu: number; sigma: number } | { kind: "value"; value: number; label: string } | null {
    const v = this.values;
    switch (this.spec.experiment) {
      case "coin": {
        const p = new Map<number, number>();
        let c = 1;
        for (let k = 0; k <= v.n; k++) {
          p.set(k, c * Math.pow(v.p, k) * Math.pow(1 - v.p, v.n - k));
          c = (c * (v.n - k)) / (k + 1);
        }
        return { kind: "pmf", p };
      }
      case "dice": {
        let dist = new Map<number, number>([[0, 1]]);
        for (let i = 0; i < v.n; i++) {
          const next = new Map<number, number>();
          for (const [s, pr] of dist) for (let f = 1; f <= v.sides; f++) next.set(s + f, (next.get(s + f) ?? 0) + pr / v.sides);
          dist = next;
        }
        return { kind: "pmf", p: dist };
      }
      case "walk": {
        const p = new Map<number, number>();
        let c = 1;
        for (let k = 0; k <= v.n; k++) {
          p.set(2 * k - v.n, c * Math.pow(0.5, v.n));
          c = (c * (v.n - k)) / (k + 1);
        }
        return { kind: "pmf", p };
      }
      case "mean":
        return { kind: "normal", mu: 0.5, sigma: Math.sqrt(1 / (12 * v.n)) };
      case "birthday": {
        let q = 1;
        for (let i = 0; i < v.n; i++) q *= 1 - i / 365;
        return { kind: "value", value: 1 - q, label: "chance of a shared birthday" };
      }
      case "pi":
        return { kind: "value", value: Math.PI, label: "π" };
      default:
        return null;
    }
  }

  /** Bars for a continuous experiment: `bins` counts across [lo, hi]. */
  histogram(bins: number): { lo: number; hi: number; counts: number[] } {
    const s = this.samples;
    if (this.spec.experiment === "mean") {
      const counts = new Array<number>(bins).fill(0);
      for (const x of s) counts[Math.min(bins - 1, Math.max(0, Math.floor(x * bins)))]++;
      return { lo: 0, hi: 1, counts };
    }
    if (s.length === 0) return { lo: 0, hi: 1, counts: new Array<number>(bins).fill(0) };
    let lo = Infinity;
    let hi = -Infinity;
    for (const x of s) (lo = Math.min(lo, x)), (hi = Math.max(hi, x));
    if (hi === lo) hi = lo + 1;
    const counts = new Array<number>(bins).fill(0);
    for (const x of s) counts[Math.min(bins - 1, Math.floor(((x - lo) / (hi - lo)) * bins))]++;
    return { lo, hi, counts };
  }
}

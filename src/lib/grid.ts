// Grid worlds: a sheet of cells that each follow a simple local rule, so big
// patterns appear on their own. Rules: life, heat, wave, fire, epidemic.
// Click or drag on the sheet to poke it (heat a spot, make a ripple, light a
// fire, start a sickness, bring a cell to life).

import { makeRng, type Rng } from "./rng";

export type GridRule = "life" | "heat" | "wave" | "fire" | "epidemic";

interface ParamDef {
  min: number;
  max: number;
  value: number;
  label: string;
}
export const RULES: Record<GridRule, { params: Record<string, ParamDef>; rate: number; title: string }> = {
  life: { params: {}, rate: 8, title: "Game of Life" },
  heat: {
    params: {
      diffusion: { min: 0, max: 0.25, value: 0.2, label: "spreading" },
      cooling: { min: 0, max: 0.05, value: 0, label: "cooling" },
    },
    rate: 40,
    title: "Heat",
  },
  wave: {
    params: {
      speed: { min: 0.05, max: 0.5, value: 0.3, label: "wave speed²" },
      damping: { min: 0, max: 0.05, value: 0.002, label: "damping" },
    },
    rate: 60,
    title: "Waves",
  },
  fire: {
    params: {
      grow: { min: 0, max: 0.05, value: 0.01, label: "regrowth" },
      lightning: { min: 0, max: 0.005, value: 0.0004, label: "lightning" },
    },
    rate: 10,
    title: "Forest fire",
  },
  epidemic: {
    params: {
      infect: { min: 0, max: 1, value: 0.35, label: "spread chance" },
      recover: { min: 0, max: 0.5, value: 0.08, label: "recovery chance" },
    },
    rate: 15,
    title: "Epidemic",
  },
};

export interface GridSpec {
  type: "grid";
  title?: string;
  rule: GridRule;
  cols: number;
  rows: number;
  init: string;
  density: number;
  sliders: { name: string; min: number; max: number; value: number; step: number; label: string }[];
  source: boolean;
  seed: number;
  rate: number;
}

type Loose = Record<string, unknown>;
const isObj = (v: unknown): v is Loose => typeof v === "object" && v !== null && !Array.isArray(v);
const num = (v: unknown): number | null => (typeof v === "number" && isFinite(v) ? v : typeof v === "string" && v.trim() !== "" && isFinite(Number(v)) ? Number(v) : null);
const str = (v: unknown, d = ""): string => (typeof v === "string" ? v : typeof v === "number" ? String(v) : d);

export const GRID_LIMITS = { cols: 120, rows: 80 };
const ALIAS: Record<string, GridRule> = { life: "life", gameoflife: "life", conway: "life", heat: "heat", diffusion: "heat", wave: "wave", waves: "wave", ripple: "wave", fire: "fire", forest: "fire", forestfire: "fire", epidemic: "epidemic", sir: "epidemic", spread: "epidemic", disease: "epidemic" };

export function normalizeGrid(raw: Loose, title?: string): GridSpec {
  const rule = ALIAS[str(raw.rule ?? raw.kind ?? raw.model).toLowerCase().replace(/[\s_-]/g, "")];
  if (!rule) throw new Error('A grid needs a "rule": "life", "heat", "wave", "fire" or "epidemic"');
  const size = Array.isArray(raw.size) && raw.size.length === 2 ? [num(raw.size[0]), num(raw.size[1])] : [null, null];
  const cols = Math.min(GRID_LIMITS.cols, Math.max(8, Math.round(size[0] ?? 48)));
  const rows = Math.min(GRID_LIMITS.rows, Math.max(8, Math.round(size[1] ?? 32)));
  const defs = RULES[rule].params;
  const sliders = (Array.isArray(raw.sliders) ? raw.sliders : []).slice(0, 4).filter(isObj).map((s) => {
    const name = str(s.name);
    const d = defs[name];
    if (!d) throw new Error(`The ${rule} rule has sliders ${Object.keys(defs).map((k) => `"${k}"`).join(", ") || "(none)"}, not "${name}"`);
    const min = num(s.min) ?? d.min;
    const max = num(s.max) ?? d.max;
    const lo = Math.min(min, max);
    const hi = Math.max(min, max) === lo ? lo + 1 : Math.max(min, max);
    return { name, min: lo, max: hi, value: Math.min(hi, Math.max(lo, num(s.value) ?? d.value)), step: num(s.step) ?? (hi - lo) / 100, label: str(s.label, d.label) };
  });
  return {
    type: "grid",
    title,
    rule,
    cols,
    rows,
    init: str(raw.init, "").toLowerCase(),
    density: Math.min(1, Math.max(0, num(raw.density) ?? (rule === "life" ? 0.3 : rule === "fire" ? 0.55 : 0.7))),
    sliders,
    source: !!raw.source,
    seed: Math.round(num(raw.seed) ?? 11),
    rate: Math.max(0.5, num(raw.rate) ?? RULES[rule].rate),
  };
}

export class Grid {
  cols: number;
  rows: number;
  a: Float32Array;
  private b: Float32Array;
  private prev: Float32Array;
  t = 0;
  params: Record<string, number> = {};
  private rng: Rng;

  constructor(public spec: GridSpec) {
    this.cols = spec.cols;
    this.rows = spec.rows;
    const n = this.cols * this.rows;
    this.a = new Float32Array(n);
    this.b = new Float32Array(n);
    this.prev = new Float32Array(n);
    this.rng = makeRng(spec.seed);
    this.reset();
  }

  private idx(c: number, r: number) {
    return r * this.cols + c;
  }

  reset() {
    const { spec, cols, rows } = this;
    this.rng = makeRng(spec.seed);
    this.t = 0;
    this.a.fill(0);
    this.prev.fill(0);
    for (const [k, d] of Object.entries(RULES[spec.rule].params)) this.params[k] = d.value;
    for (const s of spec.sliders) this.params[s.name] = s.value;
    const cx = Math.floor(cols / 2);
    const cy = Math.floor(rows / 2);
    const rnd = this.rng;
    switch (spec.rule) {
      case "life":
        if (spec.init === "glider") {
          for (const [dc, dr] of [[1, 0], [2, 1], [0, 2], [1, 2], [2, 2]]) this.a[this.idx(2 + dc, 2 + dr)] = 1;
        } else if (spec.init !== "none") for (let i = 0; i < this.a.length; i++) this.a[i] = rnd() < spec.density ? 1 : 0;
        break;
      case "heat":
        if (spec.init === "random") for (let i = 0; i < this.a.length; i++) this.a[i] = rnd() < 0.05 ? 1 : 0;
        else if (spec.init !== "none") this.blob(cx, cy, Math.max(2, Math.round(Math.min(cols, rows) / 10)), 1);
        break;
      case "wave":
        if (spec.init !== "none") this.blob(cx, cy, 2, 1);
        break;
      case "fire":
        for (let i = 0; i < this.a.length; i++) this.a[i] = rnd() < spec.density ? 1 : 0;
        if (spec.init !== "none") this.a[this.idx(cx, cy)] = 2;
        break;
      case "epidemic":
        for (let i = 0; i < this.a.length; i++) this.a[i] = rnd() < spec.density ? 0 : 3;
        if (spec.init !== "none") this.a[this.idx(cx, cy)] = 1;
        break;
    }
    this.prev.set(this.a);
  }

  private blob(cx: number, cy: number, rad: number, v: number) {
    for (let r = Math.max(0, cy - rad * 2); r <= Math.min(this.rows - 1, cy + rad * 2); r++)
      for (let c = Math.max(0, cx - rad * 2); c <= Math.min(this.cols - 1, cx + rad * 2); c++) {
        const d2 = (c - cx) ** 2 + (r - cy) ** 2;
        const val = v * Math.exp(-d2 / (rad * rad));
        if (this.spec.rule === "wave") this.a[this.idx(c, r)] += val;
        else this.a[this.idx(c, r)] = Math.max(this.a[this.idx(c, r)], val);
      }
  }

  /** Poke the sheet at a cell. */
  poke(c: number, r: number) {
    if (c < 0 || r < 0 || c >= this.cols || r >= this.rows) return;
    const i = this.idx(c, r);
    switch (this.spec.rule) {
      case "life":
        this.a[i] = 1;
        break;
      case "heat":
        this.blob(c, r, 2, 1);
        break;
      case "wave":
        this.blob(c, r, 2, 0.8);
        break;
      case "fire":
        if (this.a[i] === 1) this.a[i] = 2;
        break;
      case "epidemic":
        if (this.a[i] === 0) this.a[i] = 1;
        break;
    }
  }

  step() {
    const { cols, rows, a, b, spec } = this;
    const p = this.params;
    const rnd = this.rng;
    const at = (c: number, r: number) => a[r * cols + c];
    switch (spec.rule) {
      case "life": {
        for (let r = 0; r < rows; r++)
          for (let c = 0; c < cols; c++) {
            let n = 0;
            for (let dr = -1; dr <= 1; dr++)
              for (let dc = -1; dc <= 1; dc++) if (dc || dr) n += at((c + dc + cols) % cols, (r + dr + rows) % rows);
            const alive = a[r * cols + c] > 0;
            b[r * cols + c] = n === 3 || (alive && n === 2) ? 1 : 0;
          }
        break;
      }
      case "heat": {
        for (let r = 0; r < rows; r++)
          for (let c = 0; c < cols; c++) {
            const u = at(c, r);
            const sum = at(Math.max(0, c - 1), r) + at(Math.min(cols - 1, c + 1), r) + at(c, Math.max(0, r - 1)) + at(c, Math.min(rows - 1, r + 1));
            b[r * cols + c] = (u + p.diffusion * (sum - 4 * u)) * (1 - p.cooling);
          }
        if (spec.source) b[this.idx(Math.floor(cols / 2), Math.floor(rows / 2))] = 1;
        break;
      }
      case "wave": {
        const g = (c: number, r: number) => (c < 0 || r < 0 || c >= cols || r >= rows ? 0 : a[r * cols + c]);
        for (let r = 0; r < rows; r++)
          for (let c = 0; c < cols; c++) {
            const u = a[r * cols + c];
            const lap = g(c - 1, r) + g(c + 1, r) + g(c, r - 1) + g(c, r + 1) - 4 * u;
            b[r * cols + c] = (2 * u - this.prev[r * cols + c] + p.speed * lap) * (1 - p.damping);
          }
        this.prev.set(a);
        break;
      }
      case "fire": {
        for (let r = 0; r < rows; r++)
          for (let c = 0; c < cols; c++) {
            const s = at(c, r);
            if (s === 2) b[r * cols + c] = 0;
            else if (s === 1) {
              const burning = (c > 0 && at(c - 1, r) === 2) || (c < cols - 1 && at(c + 1, r) === 2) || (r > 0 && at(c, r - 1) === 2) || (r < rows - 1 && at(c, r + 1) === 2);
              b[r * cols + c] = burning || rnd() < p.lightning ? 2 : 1;
            } else b[r * cols + c] = rnd() < p.grow ? 1 : 0;
          }
        break;
      }
      case "epidemic": {
        for (let r = 0; r < rows; r++)
          for (let c = 0; c < cols; c++) {
            const s = at(c, r);
            if (s === 0) {
              let sick = 0;
              if (c > 0 && at(c - 1, r) === 1) sick++;
              if (c < cols - 1 && at(c + 1, r) === 1) sick++;
              if (r > 0 && at(c, r - 1) === 1) sick++;
              if (r < rows - 1 && at(c, r + 1) === 1) sick++;
              b[r * cols + c] = sick > 0 && rnd() < 1 - Math.pow(1 - p.infect, sick) ? 1 : 0;
            } else if (s === 1) b[r * cols + c] = rnd() < p.recover ? 2 : 1;
            else b[r * cols + c] = s;
          }
        break;
      }
    }
    this.a.set(b);
    this.t++;
  }

  /** Named totals, drawn as lines over time. */
  counts(): Record<string, number> {
    const out: Record<string, number> = {};
    const a = this.a;
    switch (this.spec.rule) {
      case "life": {
        let n = 0;
        for (let i = 0; i < a.length; i++) n += a[i] > 0 ? 1 : 0;
        out.alive = n;
        break;
      }
      case "heat": {
        let s = 0;
        let mx = 0;
        for (let i = 0; i < a.length; i++) ((s += a[i]), (mx = Math.max(mx, a[i])));
        out["total heat"] = s;
        out.hottest = mx;
        break;
      }
      case "wave": {
        let e = 0;
        for (let i = 0; i < a.length; i++) e += (a[i] - this.prev[i]) ** 2 + a[i] ** 2;
        out.energy = e;
        break;
      }
      case "fire": {
        let tr = 0;
        let bu = 0;
        for (let i = 0; i < a.length; i++) (a[i] === 1 && tr++, a[i] === 2 && bu++);
        out.trees = tr;
        out.burning = bu;
        break;
      }
      case "epidemic": {
        let s = 0;
        let i2 = 0;
        let r2 = 0;
        for (let i = 0; i < a.length; i++) (a[i] === 0 && s++, a[i] === 1 && i2++, a[i] === 2 && r2++);
        out.healthy = s;
        out.sick = i2;
        out.recovered = r2;
        break;
      }
    }
    return out;
  }
}

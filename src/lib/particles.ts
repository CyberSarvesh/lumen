// Many particles in a box: gas and collisions, diffusion, heat, and orbits.
// Spec (JSON, "type": "particles"):
//   box     [width, height]           the world, in your own units
//   groups  [{n, r, m, speed, color, label, ring?}]
//   collide true                       particles bounce off each other
//   walls   true                       bounce off the box (false: they fly free)
//   gravity, drag, pull                 pull is gravity between particles
//   central {x, y, m}                   a heavy centre that attracts (a sun)
//   sliders [{name: temperature|gravity|drag|pull, min, max, value}]

import { makeRng, type Rng } from "./rng";

export interface ParticleGroup {
  n: number;
  r: number;
  m: number;
  speed: number;
  color: string;
  label: string;
  /** Start on a ring around the centre, on circular orbits: [inner, outer]. */
  ring: [number, number] | null;
}
export interface ParticleSlider {
  name: "temperature" | "gravity" | "drag" | "pull";
  min: number;
  max: number;
  value: number;
  step: number;
  label: string;
}
export interface ParticleSpec {
  type: "particles";
  title?: string;
  box: [number, number];
  groups: ParticleGroup[];
  collide: boolean;
  walls: boolean;
  gravity: number;
  drag: number;
  pull: number;
  central: { x: number; y: number; m: number } | null;
  sliders: ParticleSlider[];
  histogram: boolean;
  trails: boolean;
  seed: number;
  rate: number;
}

type Loose = Record<string, unknown>;
const isObj = (v: unknown): v is Loose => typeof v === "object" && v !== null && !Array.isArray(v);
const num = (v: unknown): number | null => (typeof v === "number" && isFinite(v) ? v : typeof v === "string" && v.trim() !== "" && isFinite(Number(v)) ? Number(v) : null);
const str = (v: unknown, d = ""): string => (typeof v === "string" ? v : typeof v === "number" ? String(v) : d);

export const PARTICLE_LIMITS = { total: 300, pullTotal: 120, groups: 4, sliders: 4 };
const SLIDER_NAMES = ["temperature", "gravity", "drag", "pull"] as const;

export function normalizeParticles(raw: Loose, title?: string): ParticleSpec {
  const bx = Array.isArray(raw.box) && raw.box.length === 2 ? [num(raw.box[0]), num(raw.box[1])] : [null, null];
  const box: [number, number] = bx[0] && bx[1] && bx[0] > 0 && bx[1] > 0 ? [bx[0], bx[1]] : [10, 6];
  const groupsIn = Array.isArray(raw.groups) ? raw.groups : raw.count !== undefined || raw.n !== undefined ? [{ n: raw.count ?? raw.n }] : [];
  const groups: ParticleGroup[] = groupsIn.slice(0, PARTICLE_LIMITS.groups).filter(isObj).map((g, i) => {
    const ring = Array.isArray(g.ring) && g.ring.length === 2 && num(g.ring[0]) !== null && num(g.ring[1]) !== null ? ([Math.min(num(g.ring[0])!, num(g.ring[1])!), Math.max(num(g.ring[0])!, num(g.ring[1])!)] as [number, number]) : null;
    return {
      n: Math.max(1, Math.min(PARTICLE_LIMITS.total, Math.round(num(g.n ?? g.count) ?? 30))),
      r: Math.max(0.01, num(g.r ?? g.radius) ?? Math.min(box[0], box[1]) * 0.025),
      m: Math.max(1e-6, num(g.m ?? g.mass) ?? 1),
      speed: Math.max(0, num(g.speed) ?? 2),
      color: str(g.color, ["blue", "orange", "teal", "violet"][i % 4]),
      label: str(g.label),
      ring,
    };
  });
  if (groups.length === 0) throw new Error('A particles visual needs "groups": [{"n": 40, "speed": 2}] (or "count": 40)');
  const total = groups.reduce((s, g) => s + g.n, 0);
  if (total > PARTICLE_LIMITS.total) throw new Error(`Too many particles (${total}); the most is ${PARTICLE_LIMITS.total}`);
  const pull = num(raw.pull ?? raw.attract) ?? 0;
  const sliders: ParticleSlider[] = (Array.isArray(raw.sliders) ? raw.sliders : []).slice(0, PARTICLE_LIMITS.sliders).filter(isObj).map((s) => {
    const name = str(s.name) as ParticleSlider["name"];
    if (!SLIDER_NAMES.includes(name)) throw new Error(`A particles slider can be "temperature", "gravity", "drag" or "pull", not "${str(s.name)}"`);
    const min = num(s.min) ?? 0;
    const max = num(s.max) ?? 1;
    const lo = Math.min(min, max);
    const hi = Math.max(min, max) === lo ? lo + 1 : Math.max(min, max);
    return { name, min: lo, max: hi, value: Math.min(hi, Math.max(lo, num(s.value) ?? (name === "temperature" ? 1 : lo))), step: num(s.step) ?? (hi - lo) / 100, label: str(s.label, name) };
  });
  const c = isObj(raw.central) ? raw.central : null;
  const central = c ? { x: num(c.x) ?? box[0] / 2, y: num(c.y) ?? box[1] / 2, m: Math.max(0, num(c.m ?? c.mass) ?? 50) } : null;
  if (pull !== 0 && total > PARTICLE_LIMITS.pullTotal) throw new Error(`Gravity between particles works up to ${PARTICLE_LIMITS.pullTotal} particles`);
  return {
    type: "particles",
    title,
    box,
    groups,
    collide: raw.collide !== false && !central,
    walls: raw.walls !== false,
    gravity: num(raw.gravity) ?? 0,
    drag: Math.max(0, num(raw.drag) ?? 0),
    pull,
    central,
    sliders,
    histogram: raw.histogram !== false && !central,
    trails: !!raw.trails || !!central,
    seed: Math.round(num(raw.seed) ?? 7),
    rate: Math.max(0.05, num(raw.rate ?? raw.speed) ?? 1),
  };
}

const G = 1; // gravitational constant in simulation units

export class Particles {
  n = 0;
  x: Float64Array;
  y: Float64Array;
  vx: Float64Array;
  vy: Float64Array;
  r: Float64Array;
  m: Float64Array;
  g: Uint8Array;
  t = 0;
  /** Smoothed push on the walls per unit wall length (a pressure). */
  pressure = 0;
  temperature = 1;
  gravity: number;
  drag: number;
  pull: number;
  private rng: Rng;
  private impulse = 0;
  private window = 0;

  constructor(public spec: ParticleSpec) {
    this.n = spec.groups.reduce((s, g) => s + g.n, 0);
    this.x = new Float64Array(this.n);
    this.y = new Float64Array(this.n);
    this.vx = new Float64Array(this.n);
    this.vy = new Float64Array(this.n);
    this.r = new Float64Array(this.n);
    this.m = new Float64Array(this.n);
    this.g = new Uint8Array(this.n);
    this.gravity = spec.gravity;
    this.drag = spec.drag;
    this.pull = spec.pull;
    this.rng = makeRng(spec.seed);
    this.reset();
  }

  reset() {
    const { spec } = this;
    this.rng = makeRng(spec.seed);
    const rnd = this.rng;
    this.t = 0;
    this.pressure = 0;
    this.impulse = 0;
    this.window = 0;
    this.temperature = 1;
    for (const s of spec.sliders) if (s.name === "temperature") this.temperature = s.value;
    let i = 0;
    spec.groups.forEach((grp, gi) => {
      for (let k = 0; k < grp.n; k++, i++) {
        this.r[i] = grp.r;
        this.m[i] = grp.m;
        this.g[i] = gi;
        let placed = false;
        for (let tries = 0; tries < 200 && !placed; tries++) {
          if (grp.ring && spec.central) {
            const rad = grp.ring[0] + rnd() * (grp.ring[1] - grp.ring[0]);
            const a = rnd() * 2 * Math.PI;
            this.x[i] = spec.central.x + rad * Math.cos(a);
            this.y[i] = spec.central.y + rad * Math.sin(a);
            const v = Math.sqrt((G * spec.central.m) / Math.max(rad, 1e-6)) * (grp.speed > 0 ? grp.speed : 1);
            this.vx[i] = -Math.sin(a) * v;
            this.vy[i] = Math.cos(a) * v;
            placed = true;
          } else {
            this.x[i] = grp.r + rnd() * (spec.box[0] - 2 * grp.r);
            this.y[i] = grp.r + rnd() * (spec.box[1] - 2 * grp.r);
            placed = !spec.collide || this.clearOf(i);
            const a = rnd() * 2 * Math.PI;
            this.vx[i] = Math.cos(a) * grp.speed * this.temperature;
            this.vy[i] = Math.sin(a) * grp.speed * this.temperature;
          }
        }
      }
    });
  }

  private clearOf(i: number): boolean {
    for (let j = 0; j < i; j++) {
      const d = Math.hypot(this.x[i] - this.x[j], this.y[i] - this.y[j]);
      if (d < this.r[i] + this.r[j]) return false;
    }
    return true;
  }

  /** Change the temperature: every speed scales by the ratio. */
  setTemperature(value: number) {
    const k = this.temperature > 0 ? value / this.temperature : 1;
    for (let i = 0; i < this.n; i++) {
      this.vx[i] *= k;
      this.vy[i] *= k;
    }
    this.temperature = value;
  }

  speedOf(i: number) {
    return Math.hypot(this.vx[i], this.vy[i]);
  }
  meanSpeed() {
    let s = 0;
    for (let i = 0; i < this.n; i++) s += this.speedOf(i);
    return this.n ? s / this.n : 0;
  }
  kinetic() {
    let s = 0;
    for (let i = 0; i < this.n; i++) s += 0.5 * this.m[i] * (this.vx[i] ** 2 + this.vy[i] ** 2);
    return s;
  }
  momentum(): [number, number] {
    let px = 0;
    let py = 0;
    for (let i = 0; i < this.n; i++) {
      px += this.m[i] * this.vx[i];
      py += this.m[i] * this.vy[i];
    }
    return [px, py];
  }

  step(dt: number) {
    const { spec, n } = this;
    const [W, H] = spec.box;
    const c = spec.central;
    // forces
    for (let i = 0; i < n; i++) {
      this.vy[i] -= this.gravity * dt;
      if (this.drag > 0) {
        const k = Math.max(0, 1 - this.drag * dt);
        this.vx[i] *= k;
        this.vy[i] *= k;
      }
      if (c) {
        const dx = c.x - this.x[i];
        const dy = c.y - this.y[i];
        const d2 = dx * dx + dy * dy + 0.01;
        const f = (G * c.m) / (d2 * Math.sqrt(d2));
        this.vx[i] += dx * f * dt;
        this.vy[i] += dy * f * dt;
      }
    }
    if (this.pull !== 0) {
      for (let i = 0; i < n; i++) {
        for (let j = i + 1; j < n; j++) {
          const dx = this.x[j] - this.x[i];
          const dy = this.y[j] - this.y[i];
          const d2 = dx * dx + dy * dy + 0.05;
          const f = (this.pull * G) / (d2 * Math.sqrt(d2));
          this.vx[i] += dx * f * this.m[j] * dt;
          this.vy[i] += dy * f * this.m[j] * dt;
          this.vx[j] -= dx * f * this.m[i] * dt;
          this.vy[j] -= dy * f * this.m[i] * dt;
        }
      }
    }
    // move
    for (let i = 0; i < n; i++) {
      this.x[i] += this.vx[i] * dt;
      this.y[i] += this.vy[i] * dt;
      if (spec.walls) {
        const r = this.r[i];
        if (this.x[i] < r) ((this.x[i] = r), (this.impulse += 2 * this.m[i] * Math.abs(this.vx[i])), (this.vx[i] = Math.abs(this.vx[i])));
        else if (this.x[i] > W - r) ((this.x[i] = W - r), (this.impulse += 2 * this.m[i] * Math.abs(this.vx[i])), (this.vx[i] = -Math.abs(this.vx[i])));
        if (this.y[i] < r) ((this.y[i] = r), (this.impulse += 2 * this.m[i] * Math.abs(this.vy[i])), (this.vy[i] = Math.abs(this.vy[i])));
        else if (this.y[i] > H - r) ((this.y[i] = H - r), (this.impulse += 2 * this.m[i] * Math.abs(this.vy[i])), (this.vy[i] = -Math.abs(this.vy[i])));
      }
    }
    if (spec.collide) this.collisions();
    this.t += dt;
    this.window += dt;
    if (this.window >= 0.25) {
      const perimeter = 2 * (W + H);
      const p = this.impulse / this.window / perimeter;
      this.pressure = this.pressure === 0 ? p : this.pressure * 0.7 + p * 0.3;
      this.impulse = 0;
      this.window = 0;
    }
  }

  private collisions() {
    const n = this.n;
    for (let i = 0; i < n; i++) {
      for (let j = i + 1; j < n; j++) {
        const dx = this.x[j] - this.x[i];
        const dy = this.y[j] - this.y[i];
        const min = this.r[i] + this.r[j];
        const d2 = dx * dx + dy * dy;
        if (d2 >= min * min || d2 === 0) continue;
        const d = Math.sqrt(d2);
        const nx = dx / d;
        const ny = dy / d;
        const rel = (this.vx[j] - this.vx[i]) * nx + (this.vy[j] - this.vy[i]) * ny;
        if (rel < 0) {
          const mi = this.m[i];
          const mj = this.m[j];
          const imp = (2 * rel) / (mi + mj);
          this.vx[i] += imp * mj * nx;
          this.vy[i] += imp * mj * ny;
          this.vx[j] -= imp * mi * nx;
          this.vy[j] -= imp * mi * ny;
        }
        // push them apart so they don't stick
        const push = (min - d) / 2 + 1e-9;
        this.x[i] -= nx * push;
        this.y[i] -= ny * push;
        this.x[j] += nx * push;
        this.y[j] += ny * push;
      }
    }
  }

  /** Advance by `span` seconds in small steps. */
  advance(span: number) {
    const maxStep = 0.004;
    const steps = Math.min(250, Math.max(1, Math.ceil(span / maxStep)));
    const h = span / steps;
    for (let s = 0; s < steps; s++) this.step(h);
  }

  /** Counts of speeds in `bins` equal bins from 0 to `max`. */
  speedHistogram(bins: number, max: number): number[] {
    const out = new Array<number>(bins).fill(0);
    for (let i = 0; i < this.n; i++) out[Math.min(bins - 1, Math.floor((this.speedOf(i) / max) * bins))]++;
    return out;
  }
}

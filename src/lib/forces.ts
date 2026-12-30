// The forces on one object, worked out from how things stand: a block on a slope
// or a floor, something hanging from ropes, or forces given one by one. The tutor
// gives the setting; every force, and what they add up to, is computed here.
import { num } from "./looseJson";

type Loose = Record<string, unknown>;
export type Setup = "slope" | "flat" | "hanging" | "free";

export interface Knob {
  name: string;
  label: string;
  unit: string;
  min: number;
  max: number;
  step: number;
}

export interface ForcesSpec {
  type: "forces";
  title?: string;
  setup: Setup;
  object: string;
  g: number;
  /** What the sliders start at. */
  start: Record<string, number>;
  knobs: Knob[];
  /** For "free": the forces as given, in newtons and degrees from the right, anticlockwise. */
  given: { name: string; size: number; angle: number }[];
}

export interface Force {
  id: "weight" | "normal" | "friction" | "push" | "tension" | "given";
  name: string;
  size: number;
  /** Degrees from the right, anticlockwise. */
  angle: number;
}

export interface Result {
  forces: Force[];
  net: { size: number; angle: number };
  /** m/s². Null when the mass isn't known. */
  accel: number | null;
  /** The most that friction could be, where there is a surface. */
  mostFriction: number | null;
  lifted: boolean;
}

const RAD = Math.PI / 180;
const NOTHING = 1e-9;

const KNOBS: Record<string, Knob> = {
  angle: { name: "angle", label: "Slope", unit: "°", min: 0, max: 60, step: 1 },
  mass: { name: "mass", label: "Mass", unit: "kg", min: 0.5, max: 20, step: 0.5 },
  mu: { name: "mu", label: "Friction (μ)", unit: "", min: 0, max: 1, step: 0.05 },
  push: { name: "push", label: "Push", unit: "N", min: 0, max: 100, step: 1 },
  pushAngle: { name: "pushAngle", label: "Push, above level", unit: "°", min: -60, max: 90, step: 5 },
  left: { name: "left", label: "Left rope", unit: "°", min: 5, max: 90, step: 1 },
  right: { name: "right", label: "Right rope", unit: "°", min: 5, max: 90, step: 1 },
};

export function normalizeForces(raw: Loose, title?: string): ForcesSpec {
  const list = Array.isArray(raw.forces) ? raw.forces : [];
  const word = String(raw.setup ?? raw.surface ?? raw.scene ?? "").toLowerCase();
  const setup: Setup = /slope|incline|ramp|hill/.test(word)
    ? "slope"
    : /hang|rope|cable|sign/.test(word)
      ? "hanging"
      : /flat|floor|ground|level|table|horizontal/.test(word)
        ? "flat"
        : list.length > 0
          ? "free"
          : raw.ropes !== undefined
            ? "hanging"
            : num(raw.angle) !== null
              ? "slope"
              : "flat";
  const g = Math.max(0.1, Math.min(30, num(raw.g ?? raw.gravity) ?? 9.8));
  const object = typeof raw.object === "string" && raw.object.trim() ? raw.object.trim().slice(0, 20) : setup === "hanging" ? "lamp" : "block";
  const mass = num(raw.mass ?? raw.m);
  if (mass !== null && mass <= 0) throw new Error('"mass" has to be more than 0, in kilograms');

  if (setup === "free") {
    const given = list.slice(0, 8).map((f, i) => {
      const o = (typeof f === "object" && f !== null ? f : {}) as Loose;
      const [size, angle] = [num(o.size ?? o.magnitude ?? o.newtons), num(o.angle ?? o.direction)];
      if (size === null || angle === null) throw new Error(`Force ${i + 1} needs a "size" in newtons and an "angle" in degrees (0 is right, 90 is up)`);
      return { name: String(o.name ?? o.label ?? `Force ${i + 1}`).slice(0, 24), size: Math.abs(size), angle: size < 0 ? angle + 180 : angle };
    });
    return { type: "forces", title, setup, object, g, start: mass === null ? {} : { mass }, knobs: [], given };
  }

  const m = mass ?? 2;
  const ropes = Array.isArray(raw.ropes ?? raw.angles) ? ((raw.ropes ?? raw.angles) as unknown[]).map(num) : [];
  const start: Record<string, number> =
    setup === "slope"
      ? { angle: num(raw.angle) ?? 30, mass: m, mu: num(raw.mu ?? raw.friction) ?? 0, push: num(raw.push) ?? 0 }
      : setup === "flat"
        ? { push: num(raw.push) ?? 0, pushAngle: num(raw.pushAngle) ?? 0, mass: m, mu: num(raw.mu ?? raw.friction) ?? 0 }
        : { mass: m, left: ropes[0] ?? 90, right: ropes[1] ?? ropes[0] ?? 90 };
  if (start.mu !== undefined && (start.mu < 0 || start.mu > 2)) throw new Error('"mu" is how rough the surface is, from 0 to about 1. The app works out the friction force itself');
  if (start.angle !== undefined && (start.angle < 0 || start.angle >= 90)) throw new Error('"angle" is the slope in degrees, from 0 to 89');
  // The sliders reach past where they start, and a push past what would move it.
  const knobs = Object.keys(start)
    .filter((k) => k !== "pushAngle" || num(raw.pushAngle) !== null)
    .map((k) => {
      const base = k === "push" ? { ...KNOBS.push, max: Math.max(20, Math.ceil((m * g * 2) / 10) * 10) } : KNOBS[k];
      return { ...base, min: Math.min(base.min, start[k]), max: Math.max(base.max, start[k]) };
    });
  return { type: "forces", title, setup, object, g, start, knobs, given: [] };
}

/** The object is at rest to begin with, so friction holds it for as long as it can. */
export function solve(spec: ForcesSpec, v: Record<string, number>): Result {
  const W = (v.mass ?? 0) * spec.g;
  let forces: Force[] = [];
  let mostFriction: number | null = null;
  let lifted = false;

  if (spec.setup === "free") forces = spec.given.map((f) => ({ id: "given" as const, ...f }));
  else if (spec.setup === "hanging") {
    forces = [{ id: "weight", name: "Weight", size: W, angle: 270 }];
    const [l, r] = [v.left * RAD, v.right * RAD];
    if (v.left >= 89.999 && v.right >= 89.999) forces.push({ id: "tension", name: "Pull of the rope", size: W, angle: 90 });
    else {
      const s = Math.sin(l + r);
      forces.push({ id: "tension", name: "Left rope", size: (W * Math.cos(r)) / s, angle: 180 - v.left }, { id: "tension", name: "Right rope", size: (W * Math.cos(l)) / s, angle: v.right });
    }
  } else {
    const tilt = spec.setup === "slope" ? v.angle : 0;
    const lift = spec.setup === "flat" ? v.pushAngle * RAD : 0;
    const normal = Math.max(0, W * Math.cos(tilt * RAD) - v.push * Math.sin(lift));
    lifted = normal <= NOTHING && v.push > 0;
    mostFriction = v.mu * normal;
    // Along the surface, uphill (or to the right) counted as positive.
    const drive = v.push * Math.cos(lift) - W * Math.sin(tilt * RAD);
    const friction = Math.min(Math.abs(drive), mostFriction);
    forces = [
      { id: "weight", name: "Weight", size: W, angle: 270 },
      { id: "normal", name: "Push of the surface", size: normal, angle: 90 + tilt },
      { id: "friction", name: "Friction", size: friction, angle: drive > 0 ? 180 + tilt : tilt },
      { id: "push", name: "Push", size: v.push, angle: tilt + (spec.setup === "flat" ? v.pushAngle : 0) },
    ];
  }
  forces = forces.filter((f) => f.size > NOTHING);
  const x = forces.reduce((a, f) => a + f.size * Math.cos(f.angle * RAD), 0);
  const y = forces.reduce((a, f) => a + f.size * Math.sin(f.angle * RAD), 0);
  const size = Math.hypot(x, y);
  const small = 1e-6 * Math.max(1, ...forces.map((f) => f.size));
  const net = size < small ? { size: 0, angle: 0 } : { size, angle: (Math.atan2(y, x) / RAD + 360) % 360 };
  return { forces, net, accel: v.mass ? net.size / v.mass : null, mostFriction, lifted };
}

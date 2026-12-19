// Projectile motion without air resistance, and the rules for how the learner's
// controls and the tutor's actions change what is shown.

export interface Shot {
  speed: number; // m/s
  angle: number; // degrees above the ground
  height: number; // m
  g: number; // m/s²
}

export const LIMITS = { speed: [1, 40], angle: [0, 90], height: [0, 50], g: [1, 25] } as const;
export const PLACES = { earth: 9.81, mars: 3.71, moon: 1.62 } as const;

export interface State {
  shot: Shot;
  /** An earlier shot, drawn faint to compare against. */
  ghost: Shot | null;
  t: number;
  playing: boolean;
  note: string | null;
}

export const start = (): State => ({ shot: { speed: 20, angle: 45, height: 0, g: PLACES.earth }, ghost: null, t: 0, playing: false, note: null });

const parts = ({ speed, angle }: Shot) => {
  const a = (angle * Math.PI) / 180;
  // cos(90°) is not quite zero in floating point.
  return { vx: angle === 90 ? 0 : speed * Math.cos(a), vy: speed * Math.sin(a) };
};

export function flight(shot: Shot) {
  const { vx, vy } = parts(shot);
  const time = (vy + Math.sqrt(vy * vy + 2 * shot.g * shot.height)) / shot.g;
  return { time, range: vx * time, tPeak: vy / shot.g, peak: shot.height + (vy * vy) / (2 * shot.g) };
}

/** Where the ball is and how it is moving `t` seconds after launch; it stays where it lands. */
export function at(shot: Shot, t: number) {
  const { vx, vy } = parts(shot);
  const s = Math.max(0, Math.min(t, flight(shot).time));
  const vyNow = vy - shot.g * s;
  return { x: vx * s, y: Math.max(0, shot.height + vy * s - (shot.g * s * s) / 2), vx, vy: vyNow, speed: Math.hypot(vx, vyNow) };
}

const num = (v: unknown): number | null => (typeof v === "number" && isFinite(v) ? v : typeof v === "string" && v.trim() !== "" && isFinite(Number(v)) ? Number(v) : null);
const clamp = (v: number, [lo, hi]: readonly [number, number]) => Math.max(lo, Math.min(hi, v));

/** A reopened lesson shows where a launch ended rather than flying it again. */
export const asReplayed = (action: string): string => (action === "launch" ? "land" : action);

export function act(s: State, action: string, args: Record<string, unknown>): State {
  const rewound = { ...s, t: 0, playing: false };
  switch (action) {
    case "set_launch": {
      const shot = { ...s.shot };
      let changed = false;
      for (const key of ["speed", "angle", "height"] as const) {
        const v = num(args[key]);
        if (v === null) continue;
        shot[key] = clamp(v, LIMITS[key]);
        changed = true;
      }
      return changed ? { ...rewound, shot } : s;
    }
    case "set_gravity": {
      const place = typeof args.g === "string" ? PLACES[args.g.trim().toLowerCase() as keyof typeof PLACES] : undefined;
      const g = place ?? num(args.g);
      return g === null ? s : { ...rewound, shot: { ...s.shot, g: clamp(g, LIMITS.g) } };
    }
    case "launch":
      return { ...s, t: 0, playing: true };
    case "land":
      return { ...s, t: flight(s.shot).time, playing: false };
    case "pause":
      return { ...s, playing: false };
    case "seek": {
      const t = num(args.time);
      return t === null ? s : { ...s, t: clamp(t, [0, flight(s.shot).time]), playing: false };
    }
    case "compare":
      return { ...s, ghost: { ...s.shot } };
    case "clear_comparison":
      return { ...s, ghost: null };
    case "annotate":
      return typeof args.text === "string" ? { ...s, note: args.text } : s;
    default:
      return s;
  }
}

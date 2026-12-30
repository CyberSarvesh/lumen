// A wave travelling along, a second one to add to it, and a cork that floats where they pass.
import { num, type Act } from "../kit";

export const WIDE = 8; // metres in view
export const CORK = 4; // where the cork floats
export const SPEED = 1; // m/s, the same for every wave here, as on a rope
export const LIMITS = { size: [0.1, 0.5], length: [1, 4], shift: [0, 360] } as const;

export interface State {
  size: number; // m, from the middle to a top
  length: number; // m, from one top to the next
  second: boolean;
  size2: number;
  /** How far the second one is behind, in degrees: 180 puts its dips on the first one's tops. */
  shift: number;
  /** The second one comes from the other side. */
  opposite: boolean;
  t: number;
  playing: boolean;
  note: string | null;
}

export const start = (): State => ({ size: 0.3, length: 2, second: false, size2: 0.3, shift: 0, opposite: false, t: 0, playing: false, note: null });

const turn = 2 * Math.PI;
export const first = (s: State, x: number, t = s.t) => s.size * Math.sin((turn * (x - SPEED * t)) / s.length);
export const second = (s: State, x: number, t = s.t) => (s.second ? s.size2 * Math.sin((turn * (x + (s.opposite ? 1 : -1) * SPEED * t)) / s.length - (s.shift * Math.PI) / 180) : 0);
/** Where two waves meet, their heights simply add. */
export const height = (s: State, x: number, t = s.t) => first(s, x, t) + second(s, x, t);

/** How far the cork goes up and down, from the middle: worked out over one full swing. */
export function swing(s: State, x = CORK): number {
  const period = s.length / SPEED;
  return Math.max(...Array.from({ length: 200 }, (_, i) => Math.abs(height(s, x, (i / 200) * period))));
}

/** The first wave's top that set out from the left edge's first one, followed for as long as it runs. */
export const crest = (s: State) => s.length / 4 + SPEED * s.t;

export const act: Act<State> = (s, action, args) => {
  const take = (v: unknown, k: keyof typeof LIMITS, now: number) => num(v, LIMITS[k][0], LIMITS[k][1]) ?? now;
  switch (action) {
    case "set_wave":
      return { ...s, size: take(args.size, "size", s.size), length: take(args.length, "length", s.length), t: 0 };
    case "second_wave":
      return {
        ...s,
        second: typeof args.on === "boolean" ? args.on : true,
        size2: take(args.size, "size", s.size2),
        shift: take(args.shift, "shift", s.shift),
        opposite: typeof args.opposite === "boolean" ? args.opposite : s.opposite,
      };
    case "play":
      return { ...s, playing: true };
    case "pause":
      return { ...s, playing: false };
    case "rewind":
      return { ...s, t: 0, playing: false };
    case "annotate":
      return typeof args.text === "string" ? { ...s, note: args.text } : s;
    default:
      return s;
  }
};

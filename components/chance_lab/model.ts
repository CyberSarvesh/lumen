// Coins and dice, thrown as often as you like, with a count of what came up. For the
// coin it also keeps what came right after five heads in a row.
import { makeRng } from "@/lib/rng";
import { num, type Act } from "../kit";

export const KINDS = ["coin", "die", "two_dice"] as const;
export type Kind = (typeof KINDS)[number];
export const KIND_NAMES: Record<Kind, string> = { coin: "A coin", die: "One die", two_dice: "Two dice" };
export const FACES: Record<Kind, number[]> = { coin: [1, 0], die: [1, 2, 3, 4, 5, 6], two_dice: [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12] };
export const RUN = 5;
export const MOST = 100_000;
const KEPT = 40;
/** An ordinary run of luck: 7 heads in the first 10, then close to a half. */
const START = 178;

/** How likely each face is. */
export const chanceOf = (kind: Kind, face: number) => (kind === "coin" ? 1 / 2 : kind === "die" ? 1 / 6 : (6 - Math.abs(face - 7)) / 36);

export interface State {
  kind: Kind;
  /** The same one gives the same throws. */
  seed: number;
  thrown: number;
  counts: Record<number, number>;
  /** The newest throws, oldest first. */
  last: number[];
  /** Heads in a row just now. */
  run: number;
  /** What followed five or more heads. */
  after: { heads: number; tails: number };
  /** Share of heads as it went, spaced out more and more. */
  shares: { n: number; share: number }[];
  /** Still to throw. */
  left: number;
  note: string | null;
}

const fresh = (kind: Kind, seed: number, note: string | null = null): State => ({ kind, seed, thrown: 0, counts: {}, last: [], run: 0, after: { heads: 0, tails: 0 }, shares: [], left: 0, note });
export const start = (): State => fresh("coin", START);

export function toss(s: State, times: number): State {
  const n = Math.min(times, MOST - s.thrown);
  if (n <= 0) return { ...s, left: 0 };
  const counts = { ...s.counts };
  const after = { ...s.after };
  const shares = [...s.shares];
  let { run, thrown } = s;
  let last = s.last;
  for (let i = 0; i < n; i++) {
    // Each throw has its own number, so the same start comes out the same however it is watched.
    const rng = makeRng(s.seed * 2_000_003 + thrown);
    const die = () => 1 + Math.floor(rng() * 6);
    const face = s.kind === "coin" ? (rng() < 0.5 ? 1 : 0) : s.kind === "die" ? die() : die() + die();
    counts[face] = (counts[face] ?? 0) + 1;
    thrown++;
    if (s.kind === "coin") {
      if (run >= RUN) after[face ? "heads" : "tails"]++;
      run = face ? run + 1 : 0;
      const before = shares.at(-1)?.n ?? 0;
      if (thrown <= 20 || thrown >= before * 1.04) shares.push({ n: thrown, share: (counts[1] ?? 0) / thrown });
    }
    if (n - i <= KEPT) last = [...last, face].slice(-KEPT);
  }
  return { ...s, thrown, counts, after, shares, run, last, left: thrown >= MOST ? 0 : Math.max(0, s.left - n) };
}

/** `dt` seconds of throwing: all done in a second or two, however many. */
export const advance = (s: State, dt: number): State => toss(s, Math.min(s.left, Math.max(1, Math.ceil(s.left * dt * 3))));

export const act: Act<State> = (s, action, args, instant) => {
  switch (action) {
    case "set_experiment": {
      const kind = KINDS.find((k) => k === args.kind);
      return kind ? fresh(kind, START, s.note) : s;
    }
    case "throw_it": {
      const left = Math.round(num(args.times, 1, 10_000) ?? 1);
      return instant ? toss({ ...s, left }, left) : { ...s, left: Math.min(left, MOST - s.thrown) };
    }
    case "clear_throws":
      return fresh(s.kind, s.seed + 1, s.note);
    case "annotate":
      return typeof args.text === "string" ? { ...s, note: args.text } : s;
    default:
      return s;
  }
};

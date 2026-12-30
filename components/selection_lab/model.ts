// Beetles on the ground, and birds that find the ones that stand out. Each beetle keeps
// its colour for life; only the young that fill the gaps can differ, a little and at random.
import { makeRng, normal } from "@/lib/rng";
import { num, type Act } from "../kit";

export const HOW_MANY = 60;
export const MOST_ROUNDS = 60;
export const GROUNDS = { light: 0.15, middle: 0.5, dark: 0.85 } as const;
export type Ground = keyof typeof GROUNDS;

export interface Beetle {
  id: number;
  /** 0 light, 1 dark. */
  shade: number;
  /** The generation it was born in. */
  born: number;
}

export interface State {
  beetles: Beetle[];
  /** Places of the ones just caught, before the young fill them. Null between rounds. */
  caught: number[] | null;
  round: number;
  ground: Ground;
  birds: boolean;
  /** Whether beetles differ, and young from their parents. */
  variety: boolean;
  /** Average shade after each round. */
  means: number[];
  /** Generations still to go. */
  left: number;
  note: string | null;
}

const SEED = 5;
const FROM = 0.25;
const SPREAD = 0.12;
const CHANGE = 0.07;
const keep = (v: number) => Math.max(0, Math.min(1, v));
const mean = (b: Beetle[]) => b.reduce((a, x) => a + x.shade, 0) / b.length;

function population(variety: boolean): Beetle[] {
  const rng = makeRng(SEED);
  return Array.from({ length: HOW_MANY }, (_, id) => ({ id, shade: variety ? keep(FROM + SPREAD * normal(rng)) : FROM, born: 0 }));
}

const begin = (s: Pick<State, "ground" | "birds" | "variety" | "note">): State => {
  const beetles = population(s.variety);
  return { ...s, beetles, caught: null, round: 0, means: [mean(beetles)], left: 0 };
};
export const start = (): State => begin({ ground: "light", birds: true, variety: true, note: null });

/** How likely the birds are to find a beetle: the more it stands out, the likelier. */
export const risk = (shade: number, ground: Ground) => Math.min(0.9, 0.05 + 1.1 * Math.abs(shade - GROUNDS[ground]));

/** First half of a round: who is found. Without birds, a few die by chance, whatever their colour. */
export function hunt(s: State): State {
  const rng = makeRng(SEED * 1000 + s.round * 2 + 1);
  const caught = s.beetles.flatMap((b, i) => (rng() < (s.birds ? risk(b.shade, s.ground) : 0.3) ? [i] : []));
  // Some always get away.
  while (caught.length > HOW_MANY - 4) caught.splice(Math.floor(rng() * caught.length), 1);
  return { ...s, caught };
}

/** Second half: the ones left have young, which fill the gaps. */
export function breed(s: State): State {
  const rng = makeRng(SEED * 1000 + s.round * 2 + 2);
  const gone = new Set(s.caught ?? []);
  const parents = s.beetles.filter((_, i) => !gone.has(i));
  const round = s.round + 1;
  const beetles = s.beetles.map((b, i) => {
    if (!gone.has(i)) return b;
    const from = parents[Math.floor(rng() * parents.length)];
    return { id: round * HOW_MANY + i, shade: s.variety ? keep(from.shade + CHANGE * normal(rng)) : from.shade, born: round };
  });
  return { ...s, beetles, caught: null, round, means: [...s.means, mean(beetles)], left: Math.max(0, s.left - 1) };
}

export const act: Act<State> = (s, action, args, instant) => {
  switch (action) {
    case "set_ground":
      return typeof args.shade === "string" && args.shade in GROUNDS ? { ...s, ground: args.shade as Ground } : s;
    case "set_birds":
      return typeof args.on === "boolean" ? { ...s, birds: args.on } : s;
    case "set_variety":
      return typeof args.on === "boolean" ? begin({ ...s, variety: args.on }) : s;
    case "pass_generations": {
      const left = Math.min(Math.round(num(args.count, 1, MOST_ROUNDS) ?? 1), MOST_ROUNDS - s.round);
      let next: State = { ...s, left };
      if (instant) while (next.left > 0) next = breed(hunt(next));
      return next;
    }
    case "new_population":
      return begin(s);
    case "annotate":
      return typeof args.text === "string" ? { ...s, note: args.text } : s;
    default:
      return s;
  }
};

// Attention, worked out for real on vectors small enough to set by hand. Every word
// has what it offers and what it is looking for. How much one word looks at another
// is how well the two match (a dot product), shared out so it adds up to one (softmax).
// Then each word takes in what it looked at, and looks again.
// In a real model nobody sets these numbers: thousands for each word, all learned.

/** What the numbers in a vector stand for. (A real model's have no such names.) */
export const FEATURES = ["thing", "alive", "object", "many", "one", "water", "money", "describes", "ofAlive", "ofObject", "action"] as const;
export type Feature = (typeof FEATURES)[number];
type Vector = Partial<Record<Feature, number>>;

interface Word {
  offers: Vector;
  seeks: Vector;
  /** Looked for the second time round, together with what the first look brought. */
  then?: Vector;
}

const living = (v: Vector = {}): Word => ({ offers: { thing: 1, alive: 1, one: 1, ...v }, seeks: { action: 0.6, describes: 0.6 } });
const object = (v: Vector = {}): Word => ({ offers: { thing: 1, object: 1, one: 1, ...v }, seeks: { action: 0.6, describes: 0.6 } });
const verb = (): Word => ({ offers: { action: 1 }, seeks: { thing: 1 } });
const small = (): Word => ({ offers: {}, seeks: { thing: 0.8 } });

const WORDS: Record<string, Word> = {
  dog: living(),
  ball: object(),
  left: verb(),
  because: { offers: {}, seeks: { action: 0.8 } },
  it: { offers: { one: 0.3 }, seeks: { describes: 1.3 }, then: { thing: 0.7 } },
  was: { offers: {}, seeks: { describes: 0.9 } },
  tired: { offers: { describes: 1, ofAlive: 1 }, seeks: { alive: 1.2 } },
  flat: { offers: { describes: 1, ofObject: 1 }, seeks: { object: 1.2 } },
  she: living({ alive: 0.6 }),
  walked: verb(),
  took: verb(),
  along: small(),
  some: small(),
  river: object({ water: 1.2 }),
  money: object({ money: 1.2 }),
  to: small(),
  the: small(),
  bank: { offers: { thing: 1, object: 1, one: 1 }, seeks: { water: 1.1, money: 1.1 } },
  keys: object({ one: 0, many: 1 }),
  key: object(),
  old: { offers: { describes: 1, ofObject: 0.4 }, seeks: { object: 0.9 } },
  car: object({ thing: 0.8 }),
  cars: object({ thing: 0.8, one: 0, many: 1 }),
  are: { offers: {}, seeks: { many: 1.3 } },
  is: { offers: {}, seeks: { one: 1.3 } },
  lost: { offers: { describes: 1, ofObject: 0.5 }, seeks: { thing: 1.1 } },
};

export interface Sentence {
  id: string;
  words: string[];
  /** The word worth starting from. */
  from: number;
  /** The same sentence, one or two words apart. */
  pair: string;
}

const sentence = (id: string, text: string, from: string, pair: string): Sentence => {
  const words = text.split(" ");
  return { id, words, from: words.lastIndexOf(from), pair };
};

export const SENTENCES: readonly Sentence[] = [
  sentence("tired", "The dog left the ball because it was tired", "it", "flat"),
  sentence("flat", "The dog left the ball because it was flat", "it", "tired"),
  sentence("river", "She walked along the river to the bank", "bank", "money"),
  sentence("money", "She took some money to the bank", "bank", "river"),
  sentence("keys", "The keys to the old car are lost", "are", "key"),
  sentence("key", "The key to the old cars is lost", "is", "keys"),
];

export const sentenceOf = (id: string): Sentence => SENTENCES.find((s) => s.id === id)!;

const SHARP = 3.2;
/** A word leans a little towards those near it. */
const NEAR = 0.07;

const dot = (a: Vector, b: Vector) => FEATURES.reduce((sum, f) => sum + (a[f] ?? 0) * (b[f] ?? 0), 0);
const add = (a: Vector, b: Vector, k = 1): Vector => Object.fromEntries(FEATURES.map((f) => [f, (a[f] ?? 0) + k * (b[f] ?? 0)]));

export interface Look {
  /** What each word is looking for. */
  seeks: Vector[];
  /** weights[i][j]: how much word i looks at word j. Each row adds up to one. */
  weights: number[][];
}

/** Both looks over a sentence. `backOnly`: a word can't see the ones after it, as in a chatbot. */
export function looks(words: readonly string[], backOnly: boolean): [Look, Look] {
  const known = words.map((w) => WORDS[w.toLowerCase()]);
  const look = (seeks: Vector[]): Look => ({
    seeks,
    weights: seeks.map((q, i) => {
      const e = known.map((k, j) => (backOnly && j > i ? 0 : Math.exp(SHARP * dot(q, k.offers) - NEAR * Math.abs(i - j))));
      const sum = e.reduce((a, b) => a + b, 0);
      return e.map((v) => v / sum);
    }),
  });
  const first = look(known.map((k) => k.seeks));
  // What a word took in tells it what to look for next: something tired is alive.
  const second = look(
    known.map((k, i) => {
      const got = known.reduce<Vector>((sum, o, j) => add(sum, o.offers, first.weights[i][j]), {});
      return add(k.then ?? k.seeks, { alive: got.ofAlive ?? 0, object: got.ofObject ?? 0 });
    })
  );
  return [first, second];
}

const MEANS: Record<Feature, string> = {
  thing: "a thing",
  alive: "something alive",
  object: "an object",
  many: "more than one of something",
  one: "one of something",
  water: "a clue about water",
  money: "a clue about money",
  describes: "a word that describes",
  ofAlive: "",
  ofObject: "",
  action: "something done",
};

/** What it is looking for, in words: the strongest one or two. */
export function wanted(seeks: Vector): string {
  const best = FEATURES.filter((f) => MEANS[f] && (seeks[f] ?? 0) > 0.35).sort((a, b) => (seeks[b] ?? 0) - (seeks[a] ?? 0));
  return best.slice(0, 2).map((f) => MEANS[f]).join(" or ");
}

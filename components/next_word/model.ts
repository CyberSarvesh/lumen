// A very small language model: it counts which word follows the two before it,
// and the one before it, in a page of sentences, and keeps only the counts.
// Chatbots use a large neural network instead of counts, and pieces of words
// instead of words, but write the same way: chances, a choice, and again.

/** Everything it has read. No sentence is quoted from anywhere. */
export const READ: readonly string[] = [
  "The cat sat on the warm mat.",
  "The cat sat on the old chair.",
  "The cat sat on the warm stone and fell asleep.",
  "The cat slept by the fire.",
  "The cat chased a small bird.",
  "The dog slept by the fire.",
  "The dog sat by the door and waited.",
  "The dog chased the cat around the garden.",
  "The dog barked at the moon.",
  "The moon rose over the sea.",
  "The moon rose over the quiet hills.",
  "The moon shone on the water.",
  "The sun rose over the hills.",
  "The sun warmed the garden.",
  "The small bird sang in the garden.",
  "The small bird sat on the roof and sang.",
  "The old sailor looked at the stars.",
  "The old sailor told a story about the sea.",
  "The old sailor slept by the fire.",
  "The girl looked at the moon.",
  "The girl asked a question about the stars.",
  "The girl told a story about a small dragon.",
  "The small dragon slept on the old roof.",
  "The dragon flew over the sea.",
  "The stars shone over the quiet sea.",
  "The teacher asked a question and waited.",
  "The teacher told a story about the sun.",
  "The capital of France is Paris.",
  "Everyone knows the capital of France is Paris.",
  "The capital of Japan is Tokyo.",
  "The capital of Egypt is Cairo.",
  "The capital of Peru is Lima.",
  "The capital of Italy is Rome.",
  "The capital of Kenya is Nairobi.",
  "The capital of Norway is Oslo.",
  "The capital of Spain is Madrid.",
];

export const END = ".";
/** Before the first word of a sentence. */
const START = "^";
export const T_MIN = 0;
export const T_MAX = 2;
/** A sentence stops here even if it hasn't found its own end. */
export const LONGEST = 24;

/** Words as the model knows them: a name keeps its capital, a first word doesn't. */
export function toWords(text: string): string[] {
  const raw = text.replace(/[^\p{L}\p{N}'’.\s-]/gu, " ").replace(/\./g, " . ").split(/\s+/).filter(Boolean);
  return raw.map((w) => (KNOWN.has(w) ? w : KNOWN.has(w.toLowerCase()) ? w.toLowerCase() : (NAMES.get(w.toLowerCase()) ?? w)));
}

/** "the", "cat" → "The cat", for the page. */
export const toText = (words: readonly string[]) =>
  words.map((w, i) => (i === 0 || words[i - 1] === END ? w.charAt(0).toUpperCase() + w.slice(1) : w)).join(" ").replace(/ \./g, ".");

type Counts = Map<string, Map<string, number>>;
const add = (c: Counts, after: string, w: string) => {
  const m = c.get(after) ?? new Map<string, number>();
  c.set(after, m.set(w, (m.get(w) ?? 0) + 1));
};

const sentences = READ.map((s) => {
  const [first, ...rest] = s.slice(0, -1).split(" ");
  return [first.toLowerCase(), ...rest, END];
});
const afterTwo: Counts = new Map();
const afterOne: Counts = new Map();
const anywhere: Counts = new Map();
for (const s of sentences)
  s.forEach((w, i) => {
    const one = s[i - 1] ?? START;
    const two = s[i - 2] ?? START;
    add(afterTwo, `${two} ${one}`, w);
    add(afterOne, one, w);
    add(anywhere, "", w);
  });

export const KNOWN: ReadonlySet<string> = new Set(sentences.flat());
const NAMES = new Map([...KNOWN].filter((w) => w !== w.toLowerCase()).map((w) => [w.toLowerCase(), w]));

/** How much each count is trusted, when there is one: two words back, one word back, none. */
const TRUST = [0.8, 0.18, 0.02];

export interface Chance {
  word: string;
  p: number;
}

/** Between equals, going on comes before stopping. */
const likeliest = (a: Chance, b: Chance) => b.p - a.p || Number(a.word === END) - Number(b.word === END) || a.word.localeCompare(b.word);

/** The chance of every word it knows coming next, likeliest first. They add up to 1. */
export function chances(words: readonly string[], temperature = 1): Chance[] {
  const one = words.at(-1) ?? START;
  const two = words.at(-2) ?? START;
  const p = new Map<string, number>();
  [afterTwo.get(`${two} ${one}`), afterOne.get(one), anywhere.get("")].forEach((counts, i) => {
    if (!counts) return;
    const all = [...counts.values()].reduce((a, b) => a + b, 0);
    for (const [w, n] of counts) p.set(w, (p.get(w) ?? 0) + (TRUST[i] * n) / all);
  });
  const ranked = [...p].map(([word, v]) => ({ word, p: v })).sort(likeliest);
  if (temperature <= 0.01) return ranked.map((c, i) => ({ word: c.word, p: i === 0 ? 1 : 0 }));
  // Relative to the likeliest, so a low temperature doesn't round everything to nothing.
  const top = ranked[0].p;
  const bent = ranked.map((c) => ({ word: c.word, p: (c.p / top) ** (1 / temperature) }));
  const sum = bent.reduce((a, c) => a + c.p, 0);
  return bent.map((c) => ({ word: c.word, p: c.p / sum }));
}

/** Choose by chance, with `u` a random number from 0 up to 1. */
export function choose(from: readonly Chance[], u: number): string {
  let left = u;
  for (const c of from) {
    left -= c.p;
    if (left < 0) return c.word;
  }
  return from[0].word;
}

export const ended = (words: readonly string[]) => words.at(-1) === END || words.length >= LONGEST;

/** Add up to `count` words, stopping at the end of the sentence. */
export function write(words: readonly string[], count: number, temperature: number, random: () => number): string[] {
  const out = [...words];
  for (let i = 0; i < count && !ended(out); i++) out.push(choose(chances(out, temperature), random()));
  return out;
}

const whole = new Set(sentences.map((s) => s.join(" ")));
/** Whether a finished sentence is, word for word, one it read. */
export const wasRead = (words: readonly string[]) => whole.has(words.join(" "));

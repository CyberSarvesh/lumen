// "Find my starting sky": a few questions that jump about the map, each chosen
// to settle as much of it as it can, and what the answers light.
import { analyse, nextUp, walk, type Analysis } from "./graphMath";
import type { ConceptNode, FullGraphResponse } from "../types/lumen";

export interface PlacementQuestion {
  idea: string;
  prompt: string;
  options: string[];
  answer: string;
  /** The option a common wrong belief leads to, and that belief. */
  trap?: string;
  mixUp?: string;
}

export type Placed = {
  question: PlacementQuestion;
  /** Null: "not sure". */
  said: string | null;
  sure: boolean;
};

export const HOW_MANY = 8;

/** What an answer is worth. Nothing starts as mastered: these are first guesses. */
const LEVEL = { sure: 0.75, underSure: 0.7, guess: 0.45, underGuess: 0.3, wrong: 0.15, unsure: 0.08 };
const DARK = 0.05;

export const QUESTIONS: readonly PlacementQuestion[] = [
  // maths
  { idea: "slope", prompt: "A path rises $3$ metres for every $4$ metres along. How steep is it?", options: ["$\\frac{3}{4}$", "$\\frac{4}{3}$", "$12$"], answer: "$\\frac{3}{4}$" },
  {
    idea: "derivative",
    prompt: "What does the derivative of a function tell you at a point?",
    options: ["How high its graph is there", "How steeply its graph is climbing there", "How much area is under its graph"],
    answer: "How steeply its graph is climbing there",
    trap: "How high its graph is there",
    mixUp: "A derivative at x0 is the height (y-value) of the function f(x0) rather than the slope of its tangent line.",
  },
  { idea: "chain-rule", prompt: "What is the derivative of $(3x + 1)^2$?", options: ["$2(3x + 1)$", "$9x^2$", "$6(3x + 1)$"], answer: "$6(3x + 1)$" },
  { idea: "matrix-multiplication", prompt: "You multiply a $2 \\times 3$ matrix by a $3 \\times 4$ matrix. What size is the result?", options: ["$3 \\times 3$", "$2 \\times 4$", "It can't be done"], answer: "$2 \\times 4$" },
  { idea: "expectation", prompt: "A game pays $10$ half of the time, and nothing the other half. What does it pay on average?", options: ["$10$", "$5$", "$2.5$"], answer: "$5$" },
  { idea: "logarithm", prompt: "What is $\\log_{10} 1000$?", options: ["$3$", "$100$", "$30$"], answer: "$3$" },
  {
    idea: "probability",
    prompt: "An ordinary coin lands on heads five times in a row. What is the sixth flip likely to be?",
    options: ["Tails, because it's due", "Heads, because it's on a roll", "Either, just as likely"],
    answer: "Either, just as likely",
    trap: "Tails, because it's due",
    mixUp: "After a run of heads, tails becomes more likely.",
  },
  // physics
  {
    idea: "acceleration",
    prompt: "A ball is thrown straight up. What is its acceleration at the very top?",
    options: ["Zero", "Downwards, the same as all the way up", "Upwards"],
    answer: "Downwards, the same as all the way up",
    trap: "Zero",
    mixUp: "At the top of its flight a ball has no acceleration, because it has stopped.",
  },
  { idea: "newtons-second-law", prompt: "You push two trolleys equally hard. One is twice as heavy. How does it speed up?", options: ["Half as quickly", "Just as quickly", "Twice as quickly"], answer: "Half as quickly" },
  { idea: "conservation-of-energy", prompt: "A ball rolls down a smooth hill, with no friction. What happens to its energy?", options: ["It gains energy", "It loses energy", "Energy of height becomes energy of motion"], answer: "Energy of height becomes energy of motion" },
  { idea: "momentum", prompt: "Which has more momentum?", options: ["A 1 kg ball at 10 m/s", "A 5 kg ball at 4 m/s", "They have the same"], answer: "A 5 kg ball at 4 m/s" },
  {
    idea: "harmonic-oscillator",
    prompt: "A cork floats on a lake with no wind. Waves from a boat pass under it. What does it do?",
    options: ["It rides along with the waves", "It bobs up and down, about where it is", "It drifts towards the boat"],
    answer: "It bobs up and down, about where it is",
    trap: "It rides along with the waves",
    mixUp: "A wave carries the water along with it.",
  },
  // chemistry
  { idea: "atom", prompt: "What decides which element an atom is?", options: ["How many neutrons it has", "How many protons it has", "How heavy it is"], answer: "How many protons it has" },
  { idea: "chemical-bonding", prompt: "Sodium and chlorine make table salt. What holds it together?", options: ["Sodium gives an electron to chlorine, and opposite charges attract", "They share all their electrons equally", "Their nuclei join together"], answer: "Sodium gives an electron to chlorine, and opposite charges attract" },
  { idea: "mole", prompt: "What is a mole of something?", options: ["One gram of it", "One litre of it", "A fixed, enormous number of its particles"], answer: "A fixed, enormous number of its particles" },
  { idea: "reaction-rate", prompt: "Why does food keep longer in a fridge?", options: ["Cold slows down the reactions that spoil it", "Cold kills all the bacteria", "There is less oxygen in a fridge"], answer: "Cold slows down the reactions that spoil it" },
  {
    idea: "chemical-equilibrium",
    prompt: "A reaction reaches equilibrium. What is happening?",
    options: ["Nothing: it has stopped", "Both directions run, equally fast", "Everything has turned into product"],
    answer: "Both directions run, equally fast",
    trap: "Nothing: it has stopped",
    mixUp: "At equilibrium a reaction has stopped.",
  },
  // biology
  { idea: "cell-membrane", prompt: "What is the main job of a cell's membrane?", options: ["To make energy", "To hold the DNA", "To control what gets in and out"], answer: "To control what gets in and out" },
  { idea: "dna", prompt: "What does a gene in your DNA usually hold?", options: ["Instructions for making a protein", "Energy for the cell", "A copy of a whole cell"], answer: "Instructions for making a protein" },
  {
    idea: "cellular-respiration",
    prompt: "Do plants respire?",
    options: ["No: they photosynthesise instead", "Yes, but only at night", "Yes, day and night"],
    answer: "Yes, day and night",
    trap: "No: they photosynthesise instead",
    mixUp: "Plants photosynthesise instead of respiring.",
  },
  {
    idea: "natural-selection",
    prompt: "Antibiotics are used a lot, and resistant bacteria become common. Why?",
    options: ["Each bacterium learned to resist", "The few that already resisted survived and multiplied", "The antibiotic grew weaker"],
    answer: "The few that already resisted survived and multiplied",
    trap: "Each bacterium learned to resist",
    mixUp: "Living things change because they need to.",
  },
  // ai
  { idea: "loss-function", prompt: "When a model is trained, what does its loss measure?", options: ["How wrong its answers are", "How long training takes", "How big the model is"], answer: "How wrong its answers are" },
  {
    idea: "overfitting",
    prompt: "A model gets every training example right, and does badly on new ones. What happened?",
    options: ["It needs to train for longer", "It is too simple", "It memorised the examples"],
    answer: "It memorised the examples",
    trap: "It needs to train for longer",
    mixUp: "The longer a model trains, the better it gets.",
  },
  { idea: "neural-network", prompt: "What changes inside a neural network while it learns?", options: ["The number of its layers", "The weights on its connections", "The data it is shown"], answer: "The weights on its connections" },
  { idea: "gradient-descent", prompt: "Which way does gradient descent step?", options: ["Against the gradient: downhill", "Along the gradient: uphill", "In a random direction"], answer: "Against the gradient: downhill" },
  {
    idea: "language-model",
    prompt: "A chatbot that can't search the web answers a question. Where does the answer come from?",
    options: ["It looks it up in a store of facts", "It writes it a piece at a time, each a likely next one", "People wrote it in advance"],
    answer: "It writes it a piece at a time, each a likely next one",
    trap: "It looks it up in a store of facts",
    mixUp: "A chatbot looks its answers up in a store of facts.",
  },
  {
    idea: "hallucination",
    prompt: "A chatbot gives you an exact date, with no “maybe”. What does that tell you?",
    options: ["It has checked the date", "Nothing about whether it's right", "It is reading it from a page"],
    answer: "Nothing about whether it's right",
    trap: "It has checked the date",
    mixUp: "If a chatbot sounds sure, its answer is right.",
  },
  { idea: "attention", prompt: "“The dog left the ball because it was flat.” How can a language model tell what “it” is?", options: ["It takes the nearest thing before it", "It was given a rule for “it”", "It weighs every other word, and “flat” points to the ball"], answer: "It weighs every other word, and “flat” points to the ball" },
  { idea: "test-data", prompt: "Why are some examples kept aside while a model trains?", options: ["To see how it does on ones it never learned from", "To make training faster", "In case the others get lost"], answer: "To see how it does on ones it never learned from" },
  { idea: "ai-bias", prompt: "A program that picks job applicants learned from past hiring, which was unfair. What will it probably do?", options: ["Be fair, because it is a computer", "Pick at random", "Repeat the unfairness"], answer: "Repeat the unfairness" },
  {
    idea: "learning-rate",
    prompt: "You make the learning rate ten times bigger. What will training do?",
    options: ["Finish ten times sooner", "It may overshoot, and never settle", "Nothing different"],
    answer: "It may overshoot, and never settle",
    trap: "Finish ten times sooner",
    mixUp: "A larger learning rate always makes gradient descent converge faster to the minimum.",
  },
];

/** The one asked first of someone who has only just arrived: no subject to know, and most people have a feeling about it. */
export const FIRST = {
  question: QUESTIONS.find((q) => q.idea === "probability")!,
  right: "A coin has no memory, so the five heads before it change nothing. That's **Probability**, and it's your first light.",
  guessed: "A good guess: a coin has no memory, so the five heads before it change nothing. That's **Probability**. It glows a little now, and a lesson can light it fully.",
  wrong: "Many people feel that. But a coin has no memory, so the five heads before it change nothing: it's even, every time. That's **Probability**, and there's a five-minute lesson on it.",
  unsure: "A coin has no memory, so the five heads before it change nothing: it's even, every time. That's **Probability**, and there's a five-minute lesson on it.",
};

const isRight = (p: Placed) => p.said === p.question.answer;

/** Ideas the answers already speak for, one way or the other. */
function settled(a: Analysis, so: Placed[]): Set<string> {
  const out = new Set<string>();
  for (const p of so) {
    out.add(p.question.idea);
    for (const id of walk(a, p.question.idea, isRight(p) ? "up" : "down").keys()) out.add(id);
  }
  return out;
}

/**
 * The next question: from the subject asked about least so far, the one whose
 * answer settles the most, whichever way it goes. Null when done.
 */
export function nextQuestion(a: Analysis, so: Placed[], subjects: readonly string[]): PlacementQuestion | null {
  if (so.length >= HOW_MANY) return null;
  const known = settled(a, so);
  const subjectOf = (q: PlacementQuestion) => a.byId.get(q.idea)?.subject ?? "";
  const asked = new Map<string, number>();
  for (const p of so) asked.set(subjectOf(p.question), (asked.get(subjectOf(p.question)) ?? 0) + 1);
  const open = (id: string, dir: "up" | "down") => 1 + [...walk(a, id, dir).keys()].filter((x) => !known.has(x)).length;
  return (
    QUESTIONS.filter((q) => a.byId.has(q.idea) && subjects.includes(subjectOf(q)) && !known.has(q.idea))
      .map((q) => ({ q, asked: asked.get(subjectOf(q)) ?? 0, settles: Math.min(open(q.idea, "up"), open(q.idea, "down")) }))
      .sort((x, y) => x.asked - y.asked || y.settles - x.settles)[0]?.q ?? null
  );
}

export interface Level {
  id: string;
  mastery: number;
  evidence: string;
}

/**
 * What the answers light. A right answer lights its idea and, less, what it
 * rests on; a guess lights little; a wrong one only marks its own idea.
 */
export function levelsFrom(a: Analysis, so: Placed[]): Level[] {
  const out = new Map<string, Level>();
  const put = (id: string, mastery: number, evidence: string) => {
    if ((out.get(id)?.mastery ?? DARK) < mastery) out.set(id, { id, mastery, evidence });
  };
  for (const p of so.filter(isRight)) {
    const name = a.byId.get(p.question.idea)?.name ?? p.question.idea;
    put(p.question.idea, p.sure ? LEVEL.sure : LEVEL.guess, p.sure ? "You answered a question about it" : "You guessed right about it");
    for (const id of walk(a, p.question.idea, "up").keys()) put(id, p.sure ? LEVEL.underSure : LEVEL.underGuess, `You knew ${name}, which rests on this`);
  }
  // What they said about an idea itself counts over what another answer implies.
  for (const p of so.filter((x) => !isRight(x)))
    out.set(p.question.idea, { id: p.question.idea, mastery: p.said === null ? LEVEL.unsure : LEVEL.wrong, evidence: p.said === null ? "You weren't sure yet" : "You answered a question about it" });
  return [...out.values()];
}

/** Mix-ups the answers showed. A guess doesn't show one. */
export const mixUpsIn = (so: Placed[]) => so.filter((p) => p.sure && p.said !== null && p.said === p.question.trap && p.question.mixUp).map((p) => p.question);

/** The map with nothing learned on it, or with these levels. */
export function darkMap(g: FullGraphResponse, levels: Level[] = []): FullGraphResponse {
  const at = new Map(levels.map((l) => [l.id, l.mastery]));
  const dark = (c: ConceptNode): ConceptNode => ({ ...c, mastery: at.get(c.id) ?? DARK, learned: undefined, confidence: 0.1, due_for_review: false, next_review: "", unresolved_misconception_count: 0 });
  return { ...g, concepts: g.concepts.map(dark), misconceptions: [], sessions: [] };
}

/** What to say about the sky they found. */
export function summary(g: FullGraphResponse, levels: Level[]) {
  const lit = darkMap(g, levels);
  const a = analyse(lit.concepts, lit.edges);
  return { lit: lit.concepts.filter((c) => c.mastery >= 0.65).length, of: lit.concepts.length, ready: nextUp(a).map((c) => c.name) };
}

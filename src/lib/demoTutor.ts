// The demo tutor: a short script that stands in for the real tutor in the browser
// preview, so the lesson and check flow can be tried without the desktop app. It
// reads the demo map, picks a reply by a few simple rules and streams it in. It is
// not a model, and every turn it writes is labelled as a demo. The desktop app
// never uses it.
import type { CheckCardData, ConceptNode, FullGraphResponse, ToolChip } from "../types/lumen";

export interface DemoReply {
  text: string;
  tools: Pick<ToolChip, "name" | "category">[];
  checkCard?: CheckCardData;
  /** The idea the lesson should now be about. */
  focusId?: string;
}

interface Ctx {
  graph: FullGraphResponse | null;
  focusId: string | null;
}

const pct = (x: number) => `${Math.round(x * 100)}%`;

/* ------------------------------------------------------------ check bank */

/** Hand-written checks for the ideas the demo data leans on; others get a generated one. */
const BANK: Record<string, { card: Omit<CheckCardData, "id" | "concept_id">; why: string; example: string }> = {
  derivative: {
    card: {
      kind: "mcq",
      prompt: "On $f(x) = x^2$, what are the slope and the height at $x = 3$?",
      options: ["$f'(3) = 9$ and $f(3) = 9$", "$f'(3) = 6$ and $f(3) = 9$", "$f'(3) = 3$ and $f(3) = 6$"],
      expected_answer: "$f'(3) = 6$ and $f(3) = 9$",
      misconception_hint: "Reads the derivative as the function's height.",
      misconception_answer: "$f'(3) = 9$ and $f(3) = 9$",
    },
    why: "The height is $f(3) = 3^2 = 9$; the slope comes from $f'(x) = 2x$, so $f'(3) = 6$. Two different questions about the same point.",
    example:
      "Drive along a hill road. Your altitude is the *height* $f(x)$; how steeply the road climbs under your wheels is the *slope* $f'(x)$. On $f(x) = x^2$ at $x = 1$ you are at height $1$ but climbing $2$ per step.",
  },
  "gradient-descent": {
    card: {
      kind: "mcq",
      prompt: "At $\\theta = 3$ the loss has gradient $\\nabla L = 4$. With learning rate $\\eta = 0.5$, where does one step of gradient descent land?",
      options: ["$\\theta = 5$", "$\\theta = 1$", "$\\theta = 2.5$"],
      expected_answer: "$\\theta = 1$",
      misconception_hint: "Steps with the gradient instead of against it.",
      misconception_answer: "$\\theta = 5$",
    },
    why: "The update is $\\theta \\leftarrow \\theta - \\eta \\nabla L = 3 - 0.5 \\cdot 4 = 1$: a step *against* the gradient, downhill.",
    example:
      "Stand on a foggy hillside: you can only feel the slope under your feet. Gradient descent is taking a step in the steepest downhill direction, feeling again, and repeating. The learning rate is your stride.",
  },
  "learning-rate": {
    card: {
      kind: "mcq",
      prompt: "Gradient descent on a narrow valley overshoots and the loss grows every step. What should you try first?",
      options: ["A larger learning rate", "A smaller learning rate", "More training data"],
      expected_answer: "A smaller learning rate",
      misconception_hint: "Believes a larger learning rate always converges faster.",
      misconception_answer: "A larger learning rate",
    },
    why: "Each step jumps across the valley and lands higher than it started. A smaller stride stops the overshoot; bigger only makes it diverge faster.",
    example:
      "Try $L(\\theta) = \\theta^2$ from $\\theta = 1$. With $\\eta = 0.1$ you go $1 \\to 0.8 \\to 0.64$, settling in. With $\\eta = 1.1$ you go $1 \\to -1.2 \\to 1.44$: every step overshoots further.",
  },
  "loss-function": {
    card: {
      kind: "mcq",
      prompt: "A model predicts $3$ where the answer is $5$. What is the squared-error loss for that one example?",
      options: ["$2$", "$4$", "$-2$"],
      expected_answer: "$4$",
      misconception_hint: "Forgets to square the error.",
      misconception_answer: "$2$",
    },
    why: "The error is $5 - 3 = 2$, and the squared error is $2^2 = 4$. Squaring keeps it positive and punishes big misses more.",
    example:
      "A loss function is a single number for *how wrong* the model is. Predict house prices off by \\$10k and \\$50k: squared error scores those misses as $100$ and $2500$ (in \\$k²), so training cares far more about the big miss.",
  },
};

/** A check for any idea: which of these comes before it, or which sentence describes it. */
function generatedCheck(c: ConceptNode, g: FullGraphResponse): { card: Omit<CheckCardData, "id" | "concept_id">; why: string } {
  const byId = new Map(g.concepts.map((x) => [x.id, x]));
  const pre = g.edges.filter((e) => e.edge_type === "PREREQUISITE_OF" && e.target === c.id).map((e) => byId.get(e.source)).filter(Boolean) as ConceptNode[];
  const preIds = new Set(pre.map((p) => p.id));
  const others = g.concepts.filter((x) => x.id !== c.id && !preIds.has(x.id));
  // Prefer ideas this one unlocks as distractors: the natural confusion is the direction.
  const unlocks = new Set(g.edges.filter((e) => e.edge_type === "PREREQUISITE_OF" && e.source === c.id).map((e) => e.target));
  const distract = [...others].sort((a, b) => Number(unlocks.has(b.id)) - Number(unlocks.has(a.id)) || a.id.localeCompare(b.id)).slice(0, 2);
  if (pre.length > 0 && distract.length === 2) {
    const right = [...pre].sort((a, b) => b.mastery - a.mastery)[0];
    const options = rotate([right.name, ...distract.map((d) => d.name)], c.id.length);
    return {
      card: {
        kind: "mcq",
        prompt: `Which of these do you need *before* ${c.name}?`,
        options,
        expected_answer: right.name,
      },
      why: `${c.name} is built on ${right.name}. ${unlocks.size > 0 ? "The other choices come later, or sit elsewhere on your map." : "The other choices sit elsewhere on your map."}`,
    };
  }
  const descs = [c, ...others.slice(0, 2)].map((x) => trimDesc(x.description));
  return {
    card: {
      kind: "mcq",
      prompt: `Which of these describes ${c.name}?`,
      options: rotate(descs, c.id.length),
      expected_answer: descs[0],
    },
    why: `${c.name}: ${c.description}`,
  };
}

function rotate<T>(xs: T[], n: number): T[] {
  const k = n % xs.length;
  return [...xs.slice(k), ...xs.slice(0, k)];
}

function trimDesc(d: string) {
  const first = d.split(/(?<=\.)\s/)[0];
  return first.length > 110 ? `${first.slice(0, 107)}…` : first;
}

function checkFor(c: ConceptNode, g: FullGraphResponse): CheckCardData {
  const base = BANK[c.id]?.card ?? generatedCheck(c, g).card;
  return { ...base, id: `demo-check-${c.id}-${Date.now()}`, concept_id: c.id };
}

/* -------------------------------------------------------------- reading */

/** The idea a message is about: a `concept-id` in backticks, else the longest name it mentions. */
function mentioned(text: string, g: FullGraphResponse): ConceptNode | null {
  const id = text.match(/`([a-z0-9-]+)`/)?.[1];
  const byId = id ? g.concepts.find((c) => c.id === id) : undefined;
  if (byId) return byId;
  const t = text.toLowerCase();
  const hits = g.concepts.filter((c) => {
    const names = [c.name.toLowerCase(), c.id.replace(/-/g, " ")];
    return names.some((n) => new RegExp(`\\b${n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`).test(t));
  });
  return hits.sort((a, b) => b.name.length - a.name.length)[0] ?? null;
}

function prereqs(c: ConceptNode, g: FullGraphResponse): ConceptNode[] {
  const byId = new Map(g.concepts.map((x) => [x.id, x]));
  return g.edges
    .filter((e) => e.edge_type === "PREREQUISITE_OF" && e.target === c.id)
    .map((e) => byId.get(e.source))
    .filter((x): x is ConceptNode => Boolean(x))
    .sort((a, b) => a.mastery - b.mastery);
}

/** The weakest idea that matters: what a tutor would reach for unprompted. */
function weakest(g: FullGraphResponse): ConceptNode | null {
  return [...g.concepts].sort((a, b) => a.mastery * (1.2 - a.importance) - b.mastery * (1.2 - b.importance))[0] ?? null;
}

const names = (cs: ConceptNode[]) =>
  cs.length <= 1 ? (cs[0]?.name ?? "") : `${cs.slice(0, -1).map((c) => c.name).join(", ")} and ${cs[cs.length - 1].name}`;

/* ---------------------------------------------------------------- script */

export function demoReply(input: string, ctx: Ctx): DemoReply {
  const g = ctx.graph;
  const t = input.toLowerCase();

  if (!g || g.concepts.length === 0) {
    return {
      tools: [{ name: "get_subgraph", category: "graph" }],
      text: [
        "Your map is blank, so there is nothing for me to build on yet. The real tutor would add the first ideas as you go; this demo tutor can only follow the demo data.",
        "Pick a dataset from **Preview** at the foot of the rail, then ask again.",
      ].join("\n\n"),
    };
  }

  const focus = g.concepts.find((c) => c.id === ctx.focusId) ?? null;
  const named = mentioned(input, g);
  const target = named ?? focus ?? weakest(g)!;
  const misc = g.misconceptions.filter((m) => m.concept_id === target.id && !m.resolved);

  // "Quiz me", "check", "test me": go straight to a check.
  if (/\b(quiz|check|test)\b/.test(t)) {
    return {
      focusId: target.id,
      tools: [{ name: "get_subgraph", category: "graph" }, { name: "ask_check_question", category: "assessor" }],
      text: `A check on **${target.name}**, which your map has at ${pct(target.mastery)}. Pick an answer and say how sure you are: a confident right answer brightens it, a confident wrong one dims it.`,
      checkCard: checkFor(target, g),
    };
  }

  // "What's blocking me?", "what do I need before…"
  if (/block|need before|prereq|what do i need|stuck/.test(t)) {
    const pre = prereqs(target, g);
    const weak = pre.filter((p) => p.mastery < 0.6);
    const shadows = g.misconceptions.filter((m) => !m.resolved);
    const lines = [
      weak.length > 0
        ? `**${target.name}** rests on ${names(pre)}. The weak link is **${weak[0].name}**, at ${pct(weak[0].mastery)}: I'd shore that up first.`
        : pre.length > 0
          ? `**${target.name}** rests on ${names(pre)}, and you hold all of them well. Nothing is blocking you: we can go straight in.`
          : `**${target.name}** doesn't rest on anything else on your map, so nothing is blocking it.`,
    ];
    if (shadows.length > 0) lines.push(`One shadow is still open on your map, on **${shadows[0].concept_name}**: *"${shadows[0].statement}"*`);
    lines.push(`Say *teach me ${weak[0]?.name ?? target.name}* to start there.`);
    return {
      focusId: target.id,
      tools: [{ name: "learning_path", category: "graph" }, { name: "blocking_misconceptions", category: "graph" }],
      text: lines.join("\n\n"),
    };
  }

  // "Give me an example"
  if (/example|for instance|concrete/.test(t)) {
    const ex = BANK[target.id]?.example;
    return {
      focusId: target.id,
      tools: [],
      text: ex
        ? `${ex}\n\nWant to try it yourself? Say *quiz me*.`
        : `Take **${target.name}**: ${target.description} Look for it the next time you meet ${names(prereqs(target, g).slice(-1)) || "a related idea"}; it is usually hiding there.\n\nWant to try it yourself? Say *quiz me*.`,
    };
  }

  // "Simpler, please", "explain it differently"
  if (/simpl|another way|differently|different angle|confus|don't get|dont get/.test(t)) {
    const pre = prereqs(target, g).sort((a, b) => b.mastery - a.mastery)[0];
    return {
      focusId: target.id,
      tools: [{ name: "find_bridges", category: "graph" }],
      text: [
        `In one line: ${trimDesc(target.description)}`,
        pre
          ? `Start from what you already hold well, **${pre.name}** (${pct(pre.mastery)}). ${target.name} is what you get when you push that one step further.`
          : `There is nothing underneath it on your map, so it is a fine place to start from scratch.`,
      ].join("\n\n"),
    };
  }

  // "Teach me X", or any message that names an idea.
  if (named || /teach|explain|what is|what's|how does|why/.test(t)) {
    const pre = prereqs(target, g);
    const weak = pre.filter((p) => p.mastery < 0.5);
    const paras = [
      `**${target.name}**, at ${pct(target.mastery)} on your map. ${target.description}`,
      pre.length > 0
        ? `It rests on ${names(pre)}.${weak.length > 0 ? ` ${names(weak)} ${weak.length > 1 ? "are" : "is"} still dim, so keep ${weak.length > 1 ? "them" : "it"} in mind as we go.` : " You hold those well, so we can build straight on them."}`
        : "",
      misc.length > 0 ? `Last time you held that *"${misc[0].statement}"* Let's test that directly.` : "Before building on it, one check.",
    ];
    return {
      focusId: target.id,
      tools: [{ name: "learning_path", category: "graph" }, { name: "find_bridges", category: "graph" }, { name: "ask_check_question", category: "assessor" }],
      text: paras.filter(Boolean).join("\n\n"),
      checkCard: checkFor(target, g),
    };
  }

  return {
    tools: [],
    text: [
      "I'm the demo tutor, so I follow a short script rather than understanding you the way the real tutor does.",
      `Try *teach me ${target.name}*, *what's blocking me?*, *give me an example* or *quiz me*.`,
    ].join("\n\n"),
  };
}

/** What the demo tutor says after a check is answered (the preview grades it against the key). */
export function demoCheckFeedback(card: CheckCardData, verdict: { correct: boolean; unsure: boolean }, ctx: Ctx): DemoReply {
  const c = ctx.graph?.concepts.find((x) => x.id === card.concept_id);
  const why = BANK[card.concept_id]?.why ?? (c && ctx.graph ? generatedCheck(c, ctx.graph).why : "");
  const name = c?.name ?? card.concept_id;
  const next = c && ctx.graph ? ctx.graph.edges.find((e) => e.edge_type === "PREREQUISITE_OF" && e.source === c.id) : undefined;
  const nextName = next ? ctx.graph!.concepts.find((x) => x.id === next.target)?.name : undefined;
  const text = verdict.unsure
    ? `Saying you're not sure is useful: it tells me where to slow down, and your map stays as it was. Here is the answer: ${card.expected_answer}. ${why}\n\nSay *give me an example* and we'll go through it again.`
    : verdict.correct
      ? `Right. ${why}\n\n${name} brightened on your map.${nextName ? ` Next on your path is **${nextName}**: say *teach me ${nextName}* when you're ready.` : ""}`
      : `Not quite: the answer is ${card.expected_answer}. ${why}\n\n${name} dimmed a little on your map. Say *explain it differently* or *quiz me* to try again.`;
  return { tools: [], text };
}

/**
 * Stream a reply in: tool steps first, then the prose a few words at a time, then
 * the check. Returns a function that stops it.
 */
export function playDemoReply(
  reply: DemoReply,
  on: {
    tool: (chip: ToolChip) => void;
    toolDone: (id: string) => void;
    delta: (text: string) => void;
    check: (card: CheckCardData) => void;
    done: () => void;
  }
): () => void {
  const timers: number[] = [];
  let at = 0;
  const later = (ms: number, fn: () => void) => {
    at += ms;
    timers.push(window.setTimeout(fn, at));
  };
  reply.tools.forEach((t, i) => {
    const id = `demo-tool-${Date.now()}-${i}`;
    later(i === 0 ? 250 : 120, () => on.tool({ id, name: t.name, category: t.category, input: {}, done: false }));
    later(380, () => on.toolDone(id));
  });
  // Keep maths whole so a formula never shows half-written.
  const tokens = reply.text.match(/\$\$[\s\S]*?\$\$|\$[^$\n]*\$|\s+|[^\s$]+|\$/g) ?? [];
  later(reply.tools.length ? 200 : 450, () => {});
  for (let i = 0; i < tokens.length; i += 3) {
    const chunk = tokens.slice(i, i + 3).join("");
    later(26, () => on.delta(chunk));
  }
  if (reply.checkCard) later(300, () => on.check(reply.checkCard!));
  later(60, on.done);
  return () => timers.forEach((t) => window.clearTimeout(t));
}

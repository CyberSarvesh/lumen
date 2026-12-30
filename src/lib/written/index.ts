// The ready-made lessons, and what the screen needs to run one.
import type { FullGraphResponse, TutorTurn } from "../../types/lumen";
import { conceptId } from "../growMap";
import { balance } from "./balance";
import { beetles } from "./beetles";
import { corkOnWater } from "./corkOnWater";
import { freefall } from "./freefall";
import { isTailsDue } from "./isTailsDue";
import { moreTraining } from "./moreTraining";
import { nextWord } from "./nextWord";
import { plantsBreathe } from "./plantsBreathe";
import { slope } from "./slope";
import { soundsSure } from "./soundsSure";
import { stepSize } from "./stepSize";
import type { Say, WrittenLesson } from "./types";

export type { Say, Show, Step, WrittenLesson } from "./types";

export const LESSONS: readonly WrittenLesson[] = [slope, isTailsDue, freefall, corkOnWater, nextWord, soundsSure, stepSize, moreTraining, balance, plantsBreathe, beetles];

export const lessonById = (id: string) => LESSONS.find((l) => l.id === id);
export const lessonFor = (idea: string) => LESSONS.find((l) => l.idea === idea);

/** `n` of these, taking a different subject each time while there is one. */
export function spread(lessons: readonly WrittenLesson[], n: number): WrittenLesson[] {
  const left = [...lessons];
  const out: WrittenLesson[] = [];
  while (out.length < n && left.length) {
    const had = (l: WrittenLesson) => out.filter((o) => o.subject === l.subject).length;
    const least = Math.min(...left.map(had));
    out.push(...left.splice(left.findIndex((l) => had(l) === least), 1));
  }
  return out;
}

/** The ready-made lesson on the page and where it has got to. Once it has ended and the talk goes on, it is a lesson like any other. */
export const inWritten = (turns: TutorTurn[]) => {
  const at = turns.filter((t) => t.written).at(-1)?.written;
  const lesson = at && lessonById(at.lesson);
  if (lesson && at!.step >= lesson.steps.length && !turns.at(-1)!.written) return null;
  return lesson ? { lesson, step: at!.step, done: at!.step >= lesson.steps.length, next: at!.answered ? at!.step + 1 : null } : null;
};

const AHEAD = "[Ready-made lesson]";

/**
 * What the tutor is told before a question asked in, or just after, a
 * ready-made lesson, which it had no part in. Empty once it knows.
 * graph/disputes.rs takes this off again when it keeps the learner's words.
 */
export function forTutor(turns: TutorTurn[]): string {
  const last = turns.map((t) => !!t.written).lastIndexOf(true);
  if (last < 0 || turns.slice(last + 1).some((t) => t.role === "user")) return "";
  const lesson = lessonById(turns[last].written!.lesson);
  if (!lesson) return "";
  const card = turns.filter((t) => t.written && t.checkCard).at(-1)?.checkCard;
  const line = (s: string) => s.replace(/\s+/g, " ").trim();
  return [
    `${AHEAD} I am taking "${lesson.title}", about ${lesson.ideaName} (\`${lesson.idea}\`). It was written in advance; you didn't write it.`,
    `Just shown: ${line(turns[last].text)}`,
    card &&
      `Its last question: ${line(card.prompt)} Options: ${(card.options ?? []).join(" / ")}. ` +
        (card.answered ? `I answered "${card.answerGiven}", which was ${card.correct ? "right" : "not right"}; it is already recorded.` : "I haven't answered it yet, so don't give the answer away."),
    `${AHEAD} My question:`,
  ]
    .filter(Boolean)
    .join("\n");
}

/** The lesson for a request to be taught an idea, or helped with a mix-up on it. */
export function lessonAskedFor(text: string): WrittenLesson | undefined {
  const m = text.trim().match(/^(?:teach me|help me fix my misconception about) (.+?)(?: \(`([\w-]+)`\))?(?:[.:]|$)/i);
  if (!m) return undefined;
  // On a map that began empty, an idea's id comes from its name and may not be ours.
  return (m[2] && lessonFor(m[2])) || LESSONS.find((l) => l.ideaName.toLowerCase() === m[1].toLowerCase());
}

/** Its idea on this map: by id, or by name for one the learner brought. */
export const ideaOnMap = (l: WrittenLesson, g: FullGraphResponse | null) =>
  g?.concepts.find((c) => c.id === l.idea) ?? g?.concepts.find((c) => c.name.toLowerCase() === l.ideaName.toLowerCase());

export type Verdict = "right" | "mixedUp" | "wrong" | "unsure";

export function verdictOn(l: WrittenLesson, step: number, answer: string, unsure: boolean): Verdict {
  const ask = l.steps[step].ask;
  return unsure ? "unsure" : answer === ask.answer ? "right" : answer === ask.trap ? "mixedUp" : "wrong";
}

/** What is said to an answer. */
export function reply(l: WrittenLesson, step: number, v: Verdict): Say {
  const s = l.steps[step];
  if (v === "unsure") return { ...s.wrong, text: `Fair enough, and good to know.\n\n${s.wrong.text}` };
  return v === "right" ? s.right : v === "mixedUp" ? (s.mixedUp ?? s.wrong) : s.wrong;
}

/** Whether the lesson has seen them past the mix-up: its last two questions, both right. */
export function pastIt(l: WrittenLesson, turns: TutorTurn[]): boolean {
  const cards = turns.filter((t) => t.written?.lesson === l.id && t.checkCard).slice(-l.steps.length);
  return cards.length === l.steps.length && cards.slice(-2).every((t) => t.checkCard!.answered && t.checkCard!.correct);
}

/** The demo's map with the lesson's ideas on it. (The app adds them in Rust.) */
export function withIdeas(g: FullGraphResponse, l: WrittenLesson): FullGraphResponse {
  let next = g;
  for (const i of l.ideas) {
    const idOf = (name: string) => next.concepts.find((c) => c.name.toLowerCase() === name.toLowerCase())?.id;
    if (idOf(i.name)) continue;
    const id = conceptId(i.name, new Set(next.concepts.map((c) => c.id)));
    const today = new Date().toISOString().slice(0, 10);
    next = {
      ...next,
      concepts: [
        ...next.concepts,
        {
          id,
          name: i.name,
          subject: i.subject,
          description: i.about,
          mastery: 0.05,
          confidence: 0.1,
          importance: 0.5,
          last_reviewed: today,
          next_review: "",
          due_for_review: false,
          unresolved_misconception_count: 0,
          learner_added: true,
        },
      ],
      edges: [
        ...next.edges,
        ...(i.rests_on ?? []).flatMap((r) => {
          const source = idOf(r);
          return source ? [{ id: `e-${source}-PREREQUISITE_OF-${id}`, source, target: id, edge_type: "PREREQUISITE_OF" }] : [];
        }),
      ],
    };
  }
  return next;
}

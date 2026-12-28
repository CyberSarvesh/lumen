// The ready-made lessons, and what the screen needs to run one.
import type { FullGraphResponse, TutorTurn } from "../../types/lumen";
import { conceptId } from "../growMap";
import { balance } from "./balance";
import { freefall } from "./freefall";
import { plantsBreathe } from "./plantsBreathe";
import { slope } from "./slope";
import { stepSize } from "./stepSize";
import type { Say, WrittenLesson } from "./types";

export type { Say, Show, Step, WrittenLesson } from "./types";

export const LESSONS: readonly WrittenLesson[] = [slope, freefall, stepSize, balance, plantsBreathe];

export const lessonById = (id: string) => LESSONS.find((l) => l.id === id);
export const lessonFor = (idea: string) => LESSONS.find((l) => l.idea === idea);

/** The lesson on the page, if its last question is still open. */
export const inWritten = (turns: TutorTurn[]) => {
  const at = turns.filter((t) => t.written).at(-1)?.written;
  const lesson = at && lessonById(at.lesson);
  return lesson ? { lesson, step: at!.step, done: at!.step >= lesson.steps.length, next: at!.answered ? at!.step + 1 : null } : null;
};

/** The lesson for a request to be taught an idea, or helped with a mix-up on it. */
export function lessonAskedFor(text: string): WrittenLesson | undefined {
  const m = text.trim().match(/^(?:teach me|help me fix my misconception about) (.+?)(?: \(`([\w-]+)`\))?(?:[.:]|$)/i);
  if (!m) return undefined;
  return m[2] ? lessonFor(m[2]) : LESSONS.find((l) => l.ideaName.toLowerCase() === m[1].toLowerCase());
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

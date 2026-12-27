import type { TutorTurn } from "../types/lumen";

/** A lesson is known by what was first asked in it. */
export function lessonTitle(turns: TutorTurn[]): string {
  const first = turns.find((t) => t.role === "user")?.text ?? "";
  const said = first
    .replace(/\s*\(`[^`]*`\)/g, "") // the idea's id, sent for the tutor
    .replace(/^(teach me|i'm stuck on this:|i want to (understand|learn)( about)?|help me understand|explain)\s+/i, "")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/\.$/, "");
  if (!said) return "New lesson";
  const title = said[0].toUpperCase() + said.slice(1);
  return title.length > 48 ? `${title.slice(0, 47).trimEnd()}…` : title;
}

/**
 * The name of a lesson: the idea it is working towards, else the one it quizzed
 * on, else what was asked. The heading and the list both use this.
 */
export function lessonName(turns: TutorTurn[], goal: string | undefined, concepts: { id: string; name: string }[]): string {
  if (goal) return goal;
  const quizzed = turns.find((t) => t.checkCard)?.checkCard?.concept_id;
  return concepts.find((c) => c.id === quizzed)?.name ?? lessonTitle(turns);
}

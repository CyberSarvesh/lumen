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
 * on, else what was asked, else the instruments opened in it. The heading and the list both use this.
 */
export function lessonName(turns: TutorTurn[], goal: string | undefined, concepts: { id: string; name: string }[], instruments: string[] = []): string {
  if (goal) return goal;
  const quizzed = turns.find((t) => t.checkCard)?.checkCard?.concept_id;
  const known = concepts.find((c) => c.id === quizzed)?.name;
  if (known) return known;
  // Nothing asked yet, only something to play with.
  if (instruments.length > 0 && !turns.some((t) => t.role === "user" && t.text.trim())) return instruments.slice(0, 2).join(" and ");
  return lessonTitle(turns);
}

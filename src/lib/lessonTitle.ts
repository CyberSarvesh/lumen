import type { TutorTurn } from "../types/lumen";

/** A lesson is known by what was first asked in it. */
export function lessonTitle(turns: TutorTurn[]): string {
  const first = turns.find((t) => t.role === "user")?.text ?? "";
  const said = first
    .replace(/\s*\(`[^`]*`\)/g, "") // the idea's id, sent for the tutor
    .replace(/^(teach me|i want to (understand|learn)( about)?|help me understand|explain)\s+/i, "")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/\.$/, "");
  if (!said) return "New lesson";
  return said.length > 48 ? `${said.slice(0, 47).trimEnd()}…` : said;
}

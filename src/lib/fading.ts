// Ideas fade with time (worked out in Rust, see graph/fading.rs). `mastery` is
// what is left today; `learned` is what it was right after the last answer.
import type { ConceptNode } from "../types/lumen";

type Faded = Pick<ConceptNode, "mastery" | "learned">;

/** Mastery at the last answer. The browser preview records none, so it is mastery. */
export const wasLearned = (c: Faded): number => c.learned ?? c.mastery;

/** A sentence for an idea that has visibly dimmed since it was last answered. */
export function fadedNote(c: Faded): string | null {
  const was = wasLearned(c);
  if (was - c.mastery < 0.02) return null;
  return `It was ${Math.round(was * 100)}% when you last answered. A right answer brings it back.`;
}

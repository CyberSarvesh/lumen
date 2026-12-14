// The choices on the "Bring your notes" screen: what starts ticked, and what
// is sent to be imported.
import type { ImportPick, ImportPlan, PlanNote } from "../types/lumen";

export interface Choice {
  take: boolean;
  /** "" brings the note in without an idea. */
  subject: string;
}
export type Choices = Record<string, Choice>;

/** A note can be brought in unless the vault already has one by its title. */
export const canTake = (n: PlanNote): boolean => n.status !== "title_taken";

/**
 * Everything new starts ticked, so the usual import is one button; notes from
 * an earlier import start unticked, so running it again adds only what's new.
 */
export function startingChoices(plan: ImportPlan): Choices {
  return Object.fromEntries(
    plan.notes.map((n) => [n.rel, { take: n.status === "new" || n.status === "on_map", subject: n.subject ?? "" }])
  );
}

/** Put every note that has no subject yet into one. */
export function fillSubject(plan: ImportPlan, choices: Choices, subject: string): Choices {
  const next = { ...choices };
  for (const n of plan.notes) {
    if (next[n.rel]?.take && !next[n.rel].subject) next[n.rel] = { ...next[n.rel], subject };
  }
  return next;
}

export function picks(plan: ImportPlan, choices: Choices): ImportPick[] {
  return plan.notes
    .filter((n) => canTake(n) && choices[n.rel]?.take)
    .map((n) => ({ rel: n.rel, subject: choices[n.rel].subject || null }));
}

/** How many of the chosen notes would add a new idea, and how many would not. */
export function counts(plan: ImportPlan, choices: Choices) {
  let notes = 0;
  let ideas = 0;
  let unplaced = 0;
  for (const n of plan.notes) {
    const c = choices[n.rel];
    if (!canTake(n) || !c?.take) continue;
    notes++;
    if (n.concept_id) continue;
    if (c.subject) ideas++;
    else unplaced++;
  }
  return { notes, ideas, unplaced };
}

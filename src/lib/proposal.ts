import type { ProposedIdea } from "../types/lumen";

/** The new ideas still ticked, with the subjects the learner chose. */
export const keptIdeas = (ideas: ProposedIdea[], off: ReadonlySet<string>, subjects: Record<string, string>): ProposedIdea[] =>
  ideas.filter((i) => !i.on_map && !off.has(i.name)).map((i) => ({ ...i, subject: subjects[i.name] ?? i.subject }));

/** Links that would be made: a link to an idea left out goes with it. */
export function linkCount(kept: ProposedIdea[], all: ProposedIdea[]): number {
  const here = new Set(kept.map((i) => i.name));
  const leftOut = new Set(all.filter((i) => !i.on_map && !here.has(i.name)).map((i) => i.name));
  return kept.reduce((n, i) => n + i.rests_on.filter((r) => !leftOut.has(r)).length, 0);
}

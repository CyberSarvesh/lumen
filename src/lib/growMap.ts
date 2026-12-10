// Notes grow the map: the preview's copy of GraphStore::add_learner_concept
// (graph/tools.rs). Same rules: never overwrite, unique ids, real prerequisites.
import type { ConceptNode, FullGraphResponse } from "../types/lumen";

export const SUBJECTS = ["maths", "physics", "ai"] as const;

export function conceptId(name: string, taken: Set<string>): string {
  const base =
    name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "") || "idea";
  for (let i = 1; i < 1000; i++) {
    const id = i === 1 ? base : `${base}-${i}`;
    if (!taken.has(id)) return id;
  }
  throw new Error(`Too many ideas named '${name}'`);
}

/** Ideas a note links to that aren't on the map (and so could be added). */
export function unmappedLinks(links: string[], concepts: ConceptNode[]): string[] {
  const names = new Set(concepts.map((c) => c.name.trim().toLowerCase()));
  return links.filter((l) => !names.has(l.trim().toLowerCase()));
}

export function addLearnerConcept(
  g: FullGraphResponse,
  name: string,
  subject: string,
  restsOn: string[],
  description = ""
): FullGraphResponse {
  const n = name.trim();
  if ((n.match(/[\p{L}\p{N}]/gu) ?? []).length < 2) throw new Error("An idea needs a name");
  if (!(SUBJECTS as readonly string[]).includes(subject)) throw new Error(`Unknown subject '${subject}'`);
  const same = g.concepts.find((c) => c.name.toLowerCase() === n.toLowerCase());
  if (same) throw new Error(`${same.name} is already on your map`);
  for (const r of restsOn) if (!g.concepts.some((c) => c.id === r)) throw new Error(`No idea '${r}' on your map to rest on`);
  const id = conceptId(n, new Set(g.concepts.map((c) => c.id)));
  const today = new Date().toISOString().slice(0, 10);
  const next = new Date(Date.now() + 3 * 864e5).toISOString().slice(0, 10);
  const concept: ConceptNode = {
    id,
    name: n,
    subject,
    description: description.trim() || `${n}, added from your notes.`,
    mastery: 0.05,
    confidence: 0.1,
    importance: 0.5,
    last_reviewed: today,
    next_review: next,
    due_for_review: false,
    unresolved_misconception_count: 0,
  };
  return {
    ...g,
    concepts: [...g.concepts, concept],
    edges: [
      ...g.edges,
      ...restsOn.map((r) => ({ id: `e-${r}-PREREQUISITE_OF-${id}`, source: r, target: id, edge_type: "PREREQUISITE_OF" })),
    ],
  };
}

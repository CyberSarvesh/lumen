// Where an empty lesson can begin: what the map says is worth doing next.
import type { FullGraphResponse, StartupRecall } from "../types/lumen";
import { analyse } from "./graphMath";

/** The open mix-up holding back the most ideas. */
export const heaviestMixup = (recall: StartupRecall | null) =>
  recall?.unresolved_misconceptions.slice().sort((a, b) => b.blocked_concepts.length - a.blocked_concepts.length)[0];

export interface Start {
  kind: "mixup" | "fading" | "ready";
  conceptId: string;
  name: string;
  mastery: number;
  /** Why it is offered, in the learner's words. */
  why: string;
  /** What the idea is or, for a mix-up, what the learner has been thinking. */
  detail: string;
  /** What is sent to the tutor. */
  ask: string;
}

/** At most one mix-up, one fading idea and two ready to learn, never the same idea twice. */
export function suggestStarts(graph: FullGraphResponse): Start[] {
  const { byId, frontier } = analyse(graph.concepts, graph.edges);
  const weightiest = [...graph.concepts].sort((a, b) => b.importance - a.importance || a.name.localeCompare(b.name));
  const out: Start[] = [];
  const taken = new Set<string>();
  const add = (s: Start) => {
    taken.add(s.conceptId);
    out.push(s);
  };

  const open = graph.misconceptions
    .filter((m) => !m.resolved && byId.has(m.concept_id))
    .sort((a, b) => byId.get(b.concept_id)!.importance - byId.get(a.concept_id)!.importance)[0];
  if (open) {
    const c = byId.get(open.concept_id)!;
    add({
      kind: "mixup",
      conceptId: c.id,
      name: c.name,
      mastery: c.mastery,
      why: "Clear up a misconception",
      detail: open.statement,
      ask: `Help me fix my misconception about ${c.name} (\`${c.id}\`): "${open.statement}"`,
    });
  }

  const fading = weightiest.find((c) => c.due_for_review && !taken.has(c.id));
  if (fading) {
    add({
      kind: "fading",
      conceptId: fading.id,
      name: fading.name,
      mastery: fading.mastery,
      why: "Fading since you last saw it",
      detail: fading.description,
      ask: `Quiz me on ${fading.name} (\`${fading.id}\`).`,
    });
  }

  weightiest
    .filter((c) => frontier.has(c.id) && !taken.has(c.id))
    .slice(0, 2)
    .forEach((c) =>
      add({
        kind: "ready",
        conceptId: c.id,
        name: c.name,
        mastery: c.mastery,
        why: "Ready to learn",
        detail: c.description,
        ask: `Teach me ${c.name} (\`${c.id}\`).`,
      })
    );

  return out;
}

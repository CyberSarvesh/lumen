// How a map lit up: every recorded change in mastery, in the order it happened.
// Ideas with no recorded change yet (older maps, the sample learner) light once,
// on the day they were last reviewed.
import type { ConceptNode, MasteryPoint } from "../types/lumen";

export interface GrowthStep {
  id: string;
  name: string;
  at: string;
  mastery: number;
}

export interface Growth {
  /** What was already understood before the first dated change. */
  start: Map<string, number>;
  steps: GrowthStep[];
}

const clamp01 = (n: number) => Math.min(1, Math.max(0, n));

/** `depth` breaks ties: on one day, foundations light before what rests on them. */
export function growthOf(concepts: ConceptNode[], history: MasteryPoint[], depth: (id: string) => number = () => 0): Growth {
  const points = new Map<string, MasteryPoint[]>();
  for (const p of history) {
    if (isNaN(Date.parse(p.at))) continue;
    const mine = points.get(p.concept_id);
    if (mine) mine.push(p);
    else points.set(p.concept_id, [p]);
  }
  const start = new Map<string, number>();
  const steps: GrowthStep[] = [];
  for (const c of concepts) {
    const mine = points.get(c.id)?.sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
    if (mine) {
      start.set(c.id, clamp01(mine[0].mastery - mine[0].delta));
      for (const p of mine) steps.push({ id: c.id, name: c.name, at: p.at, mastery: clamp01(p.mastery) });
      continue;
    }
    // What was learned that day, not what forgetting has left of it since.
    const learned = clamp01(c.learned ?? c.mastery);
    const dated = learned > 0 && !isNaN(Date.parse(c.last_reviewed));
    start.set(c.id, dated ? 0 : learned);
    if (dated) steps.push({ id: c.id, name: c.name, at: c.last_reviewed, mastery: learned });
  }
  steps.sort((a, b) => Date.parse(a.at) - Date.parse(b.at) || depth(a.id) - depth(b.id));
  return { start, steps };
}

/** Two lights make no story: a history is worth playing from three. */
export const canReplay = (g: Growth) => g.steps.length >= 3;

/** Everyone's mastery once the first `n` steps have happened. */
export function masteriesAfter(g: Growth, n: number): Map<string, number> {
  const m = new Map(g.start);
  for (const s of g.steps.slice(0, Math.max(0, n))) m.set(s.id, s.mastery);
  return m;
}

/** How long each step shows: a long history plays faster, never a blur or a crawl. */
export function stepMs(steps: number): number {
  return Math.min(650, Math.max(70, 9000 / Math.max(1, steps)));
}

/** "28 November", with the year when it isn't this one. A bare date is that day here, not in UTC. */
export function dayLabel(at: string, now = new Date()): string {
  const bare = /^(\d{4})-(\d{2})-(\d{2})$/.exec(at.trim());
  const d = bare ? new Date(+bare[1], +bare[2] - 1, +bare[3]) : new Date(at);
  if (isNaN(d.getTime())) return "";
  return d.toLocaleDateString(undefined, {
    day: "numeric",
    month: "long",
    year: d.getFullYear() === now.getFullYear() ? undefined : "numeric",
  });
}

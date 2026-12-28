// The browser demo's own record of mix-ups. In the app this is all in Relate.
import type { BlockingMisconception, FullGraphResponse, MisconceptionNode } from "../types/lumen";
import { analyse, walk } from "./graphMath";

/** The map with these mix-ups on it, and each idea's count of open ones to match. */
export function withMixUps(g: FullGraphResponse, all: MisconceptionNode[]): FullGraphResponse {
  const open = (id: string) => all.filter((m) => !m.resolved && m.concept_id === id).length;
  const name = new Map(g.concepts.map((c) => [c.id, c.name]));
  return { ...g, misconceptions: all.map((m) => ({ ...m, concept_name: name.get(m.concept_id) ?? m.concept_name })), concepts: g.concepts.map((c) => ({ ...c, unresolved_misconception_count: open(c.id) })) };
}

/** Each open mix-up, and the names of the ideas in its shade. */
export function blocking(g: FullGraphResponse): BlockingMisconception[] {
  const a = analyse(g.concepts, g.edges);
  return g.misconceptions
    .filter((m) => !m.resolved && a.byId.has(m.concept_id))
    .map((m) => ({
      id: m.id,
      statement: m.statement,
      root_concept_id: m.concept_id,
      root_concept_name: a.byId.get(m.concept_id)!.name,
      blocked_concepts: [...walk(a, m.concept_id, "down").keys()].map((id) => a.byId.get(id)!.name),
    }));
}

let live: MisconceptionNode[] | null = null;
/** What the idea panel shows, once the demo's map has moved on from its data file. */
export const liveMixUps = (id: string) => live?.filter((m) => m.concept_id === id);
export const setLiveMixUps = (all: MisconceptionNode[]) => void (live = all);

/* ------------------------------------------- your own sky, kept in this browser */

const KEY = "lumen.mySky";

export interface MySky {
  levels: Record<string, number>;
  mixUps: MisconceptionNode[];
}

export function loadMySky(): MySky | null {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) ?? "null");
    return s && typeof s.levels === "object" && Array.isArray(s.mixUps) ? s : null;
  } catch {
    return null;
  }
}

export const saveMySky = (s: MySky) => localStorage.setItem(KEY, JSON.stringify(s));

export const skyOf = (g: FullGraphResponse): MySky => ({
  levels: Object.fromEntries(g.concepts.map((c) => [c.id, c.mastery])),
  mixUps: g.misconceptions,
});

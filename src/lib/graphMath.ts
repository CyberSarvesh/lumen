// Graph analysis for the map: what rests on what, what is ready to learn next,
// how two ideas connect, and what mastering one idea would open up.
import type { ConceptNode, GraphEdge } from "../types/lumen";

/** Mastery at which an idea counts as lit (matches the map's headline count). */
export const LIT = 0.65;

export interface Analysis {
  byId: Map<string, ConceptNode>;
  /** id -> its direct prerequisites */
  prereqs: Map<string, string[]>;
  /** id -> ideas it is a direct prerequisite of */
  unlocks: Map<string, string[]>;
  /** id -> every idea it touches by any relation */
  neighbors: Map<string, Set<string>>;
  /** Unlit ideas whose prerequisites are all lit: what to learn next. */
  frontier: Set<string>;
  /** Unlit ideas whose prerequisites are mostly lit (>= half): one step away. */
  nearlyReady: Set<string>;
}

export function analyse(concepts: ConceptNode[], edges: GraphEdge[]): Analysis {
  const byId = new Map(concepts.map((c) => [c.id, c]));
  const prereqs = new Map<string, string[]>();
  const unlocks = new Map<string, string[]>();
  const neighbors = new Map<string, Set<string>>();
  for (const c of concepts) {
    prereqs.set(c.id, []);
    unlocks.set(c.id, []);
    neighbors.set(c.id, new Set());
  }
  for (const e of edges) {
    if (!byId.has(e.source) || !byId.has(e.target)) continue;
    neighbors.get(e.source)!.add(e.target);
    neighbors.get(e.target)!.add(e.source);
    if (e.edge_type === "PREREQUISITE_OF") {
      prereqs.get(e.target)!.push(e.source);
      unlocks.get(e.source)!.push(e.target);
    }
  }
  const a: Analysis = { byId, prereqs, unlocks, neighbors, frontier: new Set(), nearlyReady: new Set() };
  const m = new Map(concepts.map((c) => [c.id, c.mastery]));
  a.frontier = frontierOf(a, m);
  for (const c of concepts) {
    if (c.mastery >= LIT || a.frontier.has(c.id)) continue;
    const ps = prereqs.get(c.id)!;
    const lit = ps.filter((p) => (m.get(p) ?? 0) >= LIT).length;
    if (ps.length > 0 && lit / ps.length >= 0.5) a.nearlyReady.add(c.id);
  }
  return a;
}

function frontierOf(a: Analysis, mastery: Map<string, number>): Set<string> {
  const out = new Set<string>();
  for (const [id, m] of mastery) {
    if (m >= LIT) continue;
    if (a.prereqs.get(id)!.every((p) => (mastery.get(p) ?? 0) >= LIT)) out.add(id);
  }
  return out;
}

/** The best few to learn now: ready, resting on something already known, and important. */
export function nextUp(a: Analysis, most = 3, among?: ReadonlySet<string>): ConceptNode[] {
  const builds = (c: ConceptNode) => (a.prereqs.get(c.id)!.length > 0 ? 1 : 0);
  return [...a.frontier]
    .filter((id) => !among || among.has(id))
    .map((id) => a.byId.get(id)!)
    .sort((x, y) => builds(y) - builds(x) || y.importance - x.importance || x.name.localeCompare(y.name))
    .slice(0, most);
}

/** Walk prerequisites (up) or unlocks (down) from an idea. Returns id -> hops. */
export function walk(a: Analysis, id: string, dir: "up" | "down", maxHops = Infinity): Map<string, number> {
  const next = dir === "up" ? a.prereqs : a.unlocks;
  const seen = new Map<string, number>();
  let layer = [id];
  let hop = 0;
  while (layer.length && hop < maxHops) {
    hop++;
    const nl: string[] = [];
    for (const x of layer)
      for (const y of next.get(x) ?? [])
        if (y !== id && !seen.has(y)) {
          seen.set(y, hop);
          nl.push(y);
        }
    layer = nl;
  }
  return seen;
}

/** Shortest chain of relations between two ideas (any relation, either direction). */
export function route(a: Analysis, from: string, to: string): string[] | null {
  if (from === to) return [from];
  const prev = new Map<string, string>([[from, from]]);
  const q = [from];
  while (q.length) {
    const x = q.shift()!;
    for (const y of a.neighbors.get(x) ?? []) {
      if (prev.has(y)) continue;
      prev.set(y, x);
      if (y === to) {
        const out = [to];
        let k = to;
        while (k !== from) out.unshift((k = prev.get(k)!));
        return out;
      }
      q.push(y);
    }
  }
  return null;
}

export interface Simulation {
  id: string;
  /** ideas that would become ready to learn */
  newlyReady: string[];
  /** every idea downstream, with its distance in prerequisite steps */
  ripple: Map<string, number>;
}

/** What would change if this idea were mastered? */
/** Ideas that became ready (all prerequisites lit) when `id` went from `from` to `to`. */
export function readyAfter(a: Analysis, id: string, from: number, to: number): string[] {
  const m = new Map([...a.byId.values()].map((c) => [c.id, c.mastery]));
  m.set(id, from);
  const before = frontierOf(a, m);
  m.set(id, to);
  const after = frontierOf(a, m);
  return [...after].filter((x) => !before.has(x) && x !== id);
}

export function simulate(a: Analysis, id: string): Simulation {
  const mastery = new Map([...a.byId.values()].map((c) => [c.id, c.mastery]));
  mastery.set(id, 0.92);
  const after = frontierOf(a, mastery);
  const newlyReady = [...after].filter((x) => !a.frontier.has(x) && x !== id);
  return { id, newlyReady, ripple: walk(a, id, "down") };
}

/** The least understood direct prerequisite: the weakest link holding an idea back. */
export function weakestLink(a: Analysis, id: string): ConceptNode | null {
  const ps = (a.prereqs.get(id) ?? []).map((p) => a.byId.get(p)!).filter(Boolean);
  if (!ps.length) return null;
  return ps.reduce((w, c) => (c.mastery < w.mastery ? c : w));
}

/**
 * One step along the map's connections, for the keyboard: "down" to the
 * weakest idea this one rests on (what most holds it up), "up" to the idea it
 * opens that is nearest to ready (ready-to-learn first, then the brightest).
 * Ties break by name, so the walk is the same every time. Null at an end.
 */
export function alongEdge(a: Analysis, id: string, dir: "up" | "down"): string | null {
  const ids = (dir === "down" ? a.prereqs : a.unlocks).get(id) ?? [];
  const cs = ids.map((x) => a.byId.get(x)).filter((c): c is ConceptNode => !!c);
  if (!cs.length) return null;
  const score = (c: ConceptNode) =>
    dir === "down" ? -c.mastery : (a.frontier.has(c.id) ? 2 : a.nearlyReady.has(c.id) ? 1 : 0) + c.mastery;
  return cs.sort((x, y) => score(y) - score(x) || x.name.localeCompare(y.name))[0].id;
}

function namesList(names: string[], max = 3): string {
  if (names.length <= max) return names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names.at(-1)}` : names[0];
  return `${names.slice(0, max).join(", ")} and ${names.length - max} more`;
}

/**
 * What a screen reader hears when an idea is selected on the map: its name,
 * how lit it is, and where it connects.
 */
export function announce(a: Analysis, id: string, word: (mastery: number) => string): string {
  const c = a.byId.get(id);
  if (!c) return "";
  const names = (ids: string[]) =>
    ids
      .map((x) => a.byId.get(x)?.name)
      .filter((n): n is string => !!n)
      .sort((x, y) => x.localeCompare(y));
  const rests = names(a.prereqs.get(id) ?? []);
  const opens = names(a.unlocks.get(id) ?? []);
  const parts = [`${c.name}, ${Math.round(c.mastery * 100)}%, ${word(c.mastery)}.`];
  if (a.frontier.has(id)) parts.push("Ready to learn.");
  if (c.due_for_review) parts.push("Fading.");
  parts.push(rests.length ? `Rests on ${namesList(rests)}.` : "Rests on nothing: a foundation.");
  if (opens.length) parts.push(`Opens ${namesList(opens)}.`);
  return parts.join(" ");
}

export const RELATION_WORDS: Record<string, string> = {
  PREREQUISITE_OF: "is needed for",
  PART_OF: "is part of",
  CONTRASTS_WITH: "contrasts with",
  APPLIES_TO: "applies to",
  RELATED_TO: "relates to",
};

/**
 * Where an idea sits relative to the idea being taught, in words: for the lesson
 * strip, when you point at an idea in the lesson text.
 */
export function relationTo(a: Analysis, focusId: string | null, id: string, pathIds: string[] = []): string {
  const c = a.byId.get(id);
  if (!c) return "";
  if (!focusId || !a.byId.has(focusId)) return "on your map";
  if (id === focusId) return "the idea of this lesson";
  const focus = a.byId.get(focusId)!.name;
  const stepOf = pathIds.indexOf(id);
  const up = walk(a, focusId, "up").get(id);
  if (up === 1) return `${focus} rests on it`;
  const down = walk(a, focusId, "down").get(id);
  if (down === 1) return `it opens once ${focus} is lit`;
  if (stepOf >= 0) return `step ${stepOf + 1} of ${pathIds.length} on your way`;
  if (up) return `beneath ${focus}, ${up} steps down`;
  if (down) return `${down} steps beyond ${focus}`;
  return "elsewhere on your map";
}

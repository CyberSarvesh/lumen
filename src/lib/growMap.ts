// Notes grow the map: the preview's copy of GraphStore::add_learner_concept
// (graph/tools.rs). Same rules: never overwrite, unique ids, real prerequisites.
import type { ConceptNode, FullGraphResponse, GraphEdge } from "../types/lumen";
import { packKey } from "./demoPacks";
import { SUBJECT_IDS } from "./subjects";

export const SUBJECTS = SUBJECT_IDS;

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
    learner_added: true,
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

/** Names of the ideas that rest on this one (its dependants). */
export function restingOn(g: FullGraphResponse, id: string): string[] {
  const byId = new Map(g.concepts.map((c) => [c.id, c.name]));
  return g.edges
    .filter((e) => e.edge_type === "PREREQUISITE_OF" && e.source === id)
    .map((e) => byId.get(e.target) ?? e.target)
    .sort((a, b) => a.localeCompare(b));
}

/** Why an idea can't be taken off the map, or null if it can. */
export function whyItStays(g: FullGraphResponse, id: string): string | null {
  const c = g.concepts.find((x) => x.id === id);
  if (!c) return "It isn't on your map";
  if (!c.learner_added) return `Only ideas you added from your notes can be removed; ${c.name} came with your map`;
  const held = restingOn(g, id);
  return held.length ? `${held.join(", ")} now rests on ${c.name}, so it stays` : null;
}

/** The preview's copy of GraphStore::remove_learner_concept. */
export function removeLearnerConcept(g: FullGraphResponse, id: string): FullGraphResponse {
  const why = whyItStays(g, id);
  if (why) throw new Error(why);
  return {
    ...g,
    concepts: g.concepts.filter((c) => c.id !== id),
    edges: g.edges.filter((e) => e.source !== id && e.target !== id),
    misconceptions: g.misconceptions.filter((m) => m.concept_id !== id),
  };
}

/* ------------------------------------------------ the preview remembers them */

/** What the preview keeps of the ideas you added: them, and their edges. */
export interface AddedIdeas {
  concepts: ConceptNode[];
  edges: GraphEdge[];
}

/** Your ideas in a graph, with every edge that touches one. */
export function pickAdded(g: FullGraphResponse): AddedIdeas {
  const concepts = g.concepts.filter((c) => c.learner_added);
  const ids = new Set(concepts.map((c) => c.id));
  return { concepts, edges: g.edges.filter((e) => ids.has(e.source) || ids.has(e.target)) };
}

/**
 * A snapshot with your saved ideas put back. An idea whose name the snapshot
 * now has is dropped (never two of one idea), and so is an edge to an idea
 * that isn't there any more.
 */
export function mergeAdded(g: FullGraphResponse, saved: AddedIdeas): FullGraphResponse {
  const ids = new Set(g.concepts.map((c) => c.id));
  const names = new Set(g.concepts.map((c) => c.name.trim().toLowerCase()));
  const extra = saved.concepts.filter((c) => !ids.has(c.id) && !names.has(c.name.trim().toLowerCase()));
  if (!extra.length) return g;
  for (const c of extra) ids.add(c.id);
  const have = new Set(g.edges.map((e) => e.id));
  const edges = saved.edges.filter((e) => ids.has(e.source) && ids.has(e.target) && !have.has(e.id));
  return {
    ...g,
    concepts: [...g.concepts, ...extra.map((c) => ({ ...c, learner_added: true }))],
    edges: [...g.edges, ...edges],
  };
}

const ADDED_KEY = () => packKey("lumen.addedIdeas");

export function loadAdded(): AddedIdeas {
  try {
    const s = JSON.parse(localStorage.getItem(ADDED_KEY()) ?? "null");
    if (Array.isArray(s?.concepts) && Array.isArray(s?.edges)) return s;
  } catch {
    /* nothing saved, or not readable: start without */
  }
  return { concepts: [], edges: [] };
}

/** Keep the preview's added ideas for the next visit (called after add and remove). */
export function saveAdded(g: FullGraphResponse) {
  const a = pickAdded(g);
  if (a.concepts.length) localStorage.setItem(ADDED_KEY(), JSON.stringify(a));
  else localStorage.removeItem(ADDED_KEY());
}

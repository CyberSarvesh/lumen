// Study together: your map beside what a friend chose to share of theirs. All
// of it is worked out here, on this computer, and none of it is kept.
import type { ConceptNode, FullGraphResponse, GraphEdge, StudyFile } from "../types/lumen";
import { LIT } from "./graphMath";

/** "unshared": they left it out of their file, which says nothing about how well they know it. */
export type Group = "both" | "you" | "them" | "neither" | "unshared";

export interface TwoIdea {
  id: string;
  name: string;
  subject: string;
  importance: number;
  /** null: not on your map. */
  mine: number | null;
  /** null: not in their file. */
  theirs: number | null;
  group: Group;
}

export interface Comparison {
  ideas: TwoIdea[];
  edges: GraphEdge[];
  groups: Record<Group, TwoIdea[]>;
  /** Ideas in their file that are on your map too. */
  shared: number;
  /** Best first. */
  youTeach: TwoIdea[];
  theyTeach: TwoIdea[];
  /** Dark for both of you, best place to start first. */
  together: TwoIdea[];
}

const lit = (v: number | null) => v !== null && v >= LIT;
const groupOf = (mine: number | null, theirs: number | null): Group =>
  theirs === null ? "unshared" : lit(mine) ? (lit(theirs) ? "both" : "you") : lit(theirs) ? "them" : "neither";

export function compare(graph: FullGraphResponse, study: StudyFile): Comparison {
  const byId = new Map(study.ideas.filter((i) => i.on_map).map((i) => [i.on_map!, i.lit]));
  // An id of theirs must never be taken for one of yours.
  const idOf = new Map(study.ideas.map((i) => [i.name, i.on_map ?? `their:${i.name}`]));
  const make = (id: string, name: string, subject: string, importance: number, mine: number | null, theirs: number | null): TwoIdea => ({
    id, name, subject, importance, mine, theirs, group: groupOf(mine, theirs),
  });
  const ideas = [
    ...graph.concepts.map((c) => make(c.id, c.name, c.subject, c.importance, c.mastery, byId.get(c.id) ?? null)),
    ...study.ideas.filter((i) => !i.on_map).map((i) => make(idOf.get(i.name)!, i.name, i.subject, 0.5, null, i.lit)),
  ];

  // Your own links stand; theirs only add what is about an idea you don't have.
  const own = new Set(graph.concepts.map((c) => c.id));
  const edges = [...graph.edges];
  for (const i of study.ideas)
    for (const r of i.rests_on ?? []) {
      const [source, target] = [idOf.get(r), idOf.get(i.name)!];
      if (source && !(own.has(source) && own.has(target))) edges.push({ id: `their:${source}>${target}`, source, target, edge_type: "PREREQUISITE_OF" });
    }

  const all = new Map(ideas.map((i) => [i.id, i]));
  const under = new Map<string, TwoIdea[]>();
  for (const e of edges) {
    const from = all.get(e.source);
    if (e.edge_type === "PREREQUISITE_OF" && from) under.set(e.target, [...(under.get(e.target) ?? []), from]);
  }
  /** Foundations not known to be lit: the fewer, the readier they are for it. */
  const missing = (i: TwoIdea, side: "mine" | "theirs") => (under.get(i.id) ?? []).filter((p) => !lit(p[side])).length;
  const rank = (list: TwoIdea[], score: (i: TwoIdea) => number[]) =>
    list
      .map((i) => ({ i, s: score(i) }))
      .sort((a, b) => a.s.map((v, n) => v - b.s[n]).find((d) => d !== 0) ?? a.i.name.localeCompare(b.i.name))
      .map((x) => x.i);

  const groups: Comparison["groups"] = { both: [], you: [], them: [], neither: [], unshared: [] };
  for (const i of ideas) groups[i.group].push(i);
  // Teaching an idea you have mixed up would pass the mix-up on.
  const mixed = new Set(graph.concepts.filter((c: ConceptNode) => c.unresolved_misconception_count > 0).map((c) => c.id));
  return {
    ideas,
    edges,
    groups,
    shared: byId.size,
    youTeach: rank(groups.you.filter((i) => !mixed.has(i.id)), (i) => [missing(i, "theirs"), i.theirs! - i.mine!]),
    theyTeach: rank(groups.them, (i) => [missing(i, "mine"), i.mine === null ? 1 : 0, (i.mine ?? 0) - i.theirs!]),
    together: rank(groups.neither.filter((i) => i.mine !== null), (i) => [missing(i, "mine") + missing(i, "theirs"), -i.importance]),
  };
}

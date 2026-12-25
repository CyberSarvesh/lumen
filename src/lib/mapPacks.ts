// Map packs: part of a map in a file. Reading, checking and writing them is the
// backend's job (graph/map_pack.rs). Here: the packs that come with Lumen, and
// the small sums the two screens show.
import type { FullGraphResponse, GraphEdge, PackIdea } from "../types/lumen";

export interface SharedPack {
  file: string;
  title: string;
  by: string;
  about: string;
  count: number;
  /** The file itself, for the backend to read. */
  text: string;
}

/** Every file in map-packs/, by title. A new file there needs no code. */
export function sharedPacks(files: Record<string, string>): SharedPack[] {
  return Object.entries(files)
    .flatMap(([file, text]) => {
      try {
        const p = JSON.parse(text);
        return [{ file, title: String(p.title), by: String(p.by ?? ""), about: String(p.about ?? ""), count: p.ideas.length as number, text }];
      } catch {
        return []; // The Rust tests fail on a broken file, so none ships.
      }
    })
    .sort((a, b) => a.title.localeCompare(b.title));
}

const LINKS = ["rests_on", "part_of", "applies_to", "related_to", "contrasts_with"] as const;

/** The new ideas still ticked, with the subjects the learner chose. */
export const keptFromPack = (ideas: PackIdea[], off: ReadonlySet<string>, subjects: Record<string, string>): PackIdea[] =>
  ideas.filter((i) => i.on_map || !off.has(i.name)).map((i) => (i.on_map ? i : { ...i, subject: subjects[i.name] ?? i.subject }));

/** Links that would be made: a link to an idea left out goes with it. */
export function packLinks(kept: PackIdea[], all: PackIdea[]): number {
  const here = new Set(kept.map((i) => i.name));
  const out = new Set(all.filter((i) => !here.has(i.name)).map((i) => i.name));
  const fresh = new Set(kept.filter((i) => !i.on_map).map((i) => i.name));
  let n = 0;
  for (const i of kept) for (const k of LINKS) n += (i[k] ?? []).filter((r) => !out.has(r) && (fresh.has(i.name) || fresh.has(r))).length;
  return n;
}

/** Everything the chosen ideas rest on, however far down, that isn't chosen yet. */
export function missingFoundations(edges: GraphEdge[], chosen: ReadonlySet<string>): string[] {
  const under = new Map<string, string[]>();
  for (const e of edges) if (e.edge_type === "PREREQUISITE_OF") under.set(e.target, [...(under.get(e.target) ?? []), e.source]);
  const found = new Set<string>();
  const queue = [...chosen];
  for (let at = queue.pop(); at !== undefined; at = queue.pop())
    for (const id of under.get(at) ?? [])
      if (!chosen.has(id) && !found.has(id)) {
        found.add(id);
        queue.push(id);
      }
  return [...found];
}

/** Links between the chosen ideas: the ones that go in the file. */
export const linksAmong = (g: FullGraphResponse, chosen: ReadonlySet<string>): number =>
  g.edges.filter((e) => chosen.has(e.source) && chosen.has(e.target)).length;

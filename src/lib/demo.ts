// Browser demo mode: when the app runs outside Tauri (plain `npm run dev`), read-only
// calls are served from a snapshot of the seeded graph (`lumen-cli export-demo`).
// Writes and the tutor are unavailable there; the UI says so instead of failing.
import type {
  ConceptDetail,
  FullGraphResponse,
  NotebookPage,
  LearningPathResponse,
  StartupRecall,
} from "../types/lumen";

interface DemoData {
  graph: FullGraphResponse;
  recall: StartupRecall;
  details: Record<string, ConceptDetail>;
  paths: Record<string, LearningPathResponse>;
  notes: NotebookPage[];
}

import { previewHistory } from "./history";
import { currentPack } from "./demoPacks";
import { loadAdded, mergeAdded } from "./growMap";

const EMPTY: DemoData = {
  graph: { concepts: [], edges: [], misconceptions: [], sessions: [], store_path: ":memory:" },
  recall: { last_session: null, unresolved_misconceptions: [], due_concepts: [] },
  details: {},
  paths: {},
  notes: [],
};

let cache: { pack: string; data: Promise<DemoData> } | null = null;

/** The current pack's snapshot, fetched once per pack. */
function load(): Promise<DemoData> {
  const pack = currentPack();
  if (cache?.pack !== pack.id) {
    const url = pack.url;
    cache = {
      pack: pack.id,
      data: !url
        ? Promise.resolve(EMPTY)
        : fetch(url).then((r) => {
            if (!r.ok) throw new Error(`Demo data not found at ${url}. Run: npm run demo:export`);
            return r.json() as Promise<DemoData>;
          }),
    };
  }
  return cache.data;
}

export const demo = {
  async graph(subject?: string | null): Promise<FullGraphResponse> {
    // Ideas you added from your notes in this browser come back with the map.
    const graph = mergeAdded((await load()).graph, loadAdded());
    if (!subject) return graph;
    const keep = new Set(graph.concepts.filter((c) => c.subject === subject).map((c) => c.id));
    return {
      ...graph,
      concepts: graph.concepts.filter((c) => keep.has(c.id)),
      edges: graph.edges.filter((e) => keep.has(e.source) && keep.has(e.target)),
      misconceptions: graph.misconceptions.filter((m) => keep.has(m.concept_id)),
    };
  },
  async recall(): Promise<StartupRecall> {
    return (await load()).recall;
  },
  async detail(id: string): Promise<ConceptDetail> {
    const d = (await load()).details[id];
    if (!d) throw new Error(`Concept '${id}' not found`);
    return { ...d, history: previewHistory(id) };
  },
  async notes(): Promise<NotebookPage[]> {
    return (await load()).notes ?? [];
  },
  async path(id: string): Promise<LearningPathResponse> {
    const p = (await load()).paths[id];
    if (!p) throw new Error(`No learning path for '${id}'`);
    return p;
  },
};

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

let cache: Promise<DemoData> | null = null;

function load(): Promise<DemoData> {
  cache ??= fetch("/demo/lumen-demo.json").then((r) => {
    if (!r.ok) throw new Error("Demo data not found. Run: npm run demo:export");
    return r.json() as Promise<DemoData>;
  });
  return cache;
}

export const demo = {
  async graph(subject?: string | null): Promise<FullGraphResponse> {
    const { graph } = await load();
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

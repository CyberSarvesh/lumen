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
import { currentPack, MY_PACK } from "./demoPacks";
import { loadAdded, mergeAdded } from "./growMap";
import { darkMap } from "./placement";
import { blocking, liveMixUps, loadMySky, setLiveMixUps, withMixUps } from "./mixUps";

/** The demo's data with nothing of the sample learner left in it. */
function withoutMaya(d: DemoData): DemoData {
  const sky = loadMySky();
  const levels = Object.entries(sky?.levels ?? {}).map(([id, mastery]) => ({ id, mastery, evidence: "" }));
  const graph = withMixUps(darkMap(d.graph, levels), sky?.mixUps ?? []);
  const byId = new Map(graph.concepts.map((c) => [c.id, c]));
  return {
    graph,
    recall: { last_session: null, unresolved_misconceptions: blocking(graph), due_concepts: [] },
    details: Object.fromEntries(
      Object.entries(d.details).map(([id, x]) => [id, { ...x, concept: byId.get(id) ?? x.concept, misconceptions: [], checks: [], sessions: [], bridges: [], history: [] }])
    ),
    paths: Object.fromEntries(
      Object.entries(d.paths).map(([id, p]) => [
        id,
        { ...p, target_mastery: byId.get(id)?.mastery ?? 0, steps: p.steps.map((s) => ({ ...s, mastery: byId.get(s.id)?.mastery ?? 0, unresolved_misconceptions: [] })) },
      ])
    ),
    notes: [],
  };
}

/** Every idea there is, dark: what "Find my starting sky" lights. */
export async function darkSky(): Promise<FullGraphResponse> {
  const r = await fetch(MY_PACK.url!);
  if (!r.ok) throw new Error("The map of ideas could not be read.");
  return darkMap(((await r.json()) as DemoData).graph);
}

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
          }).then((d) => (pack.id === "mine" ? withoutMaya(d) : d)),
    };
  }
  return cache.data;
}

/** Read the data again next time: "mine" is made from what was just saved. */
export const forgetDemo = () => void (cache = null);

export const demo = {
  async graph(subject?: string | null): Promise<FullGraphResponse> {
    // Ideas you added from your notes in this browser come back with the map.
    const graph = mergeAdded((await load()).graph, loadAdded());
    setLiveMixUps(graph.misconceptions);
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
    return { ...d, misconceptions: liveMixUps(id) ?? d.misconceptions, history: previewHistory(id) };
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

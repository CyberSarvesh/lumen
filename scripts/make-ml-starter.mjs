// Builds the "AI/ML starter" preview pack from the seeded demo snapshot: only the
// ideas in the `ai` subject, as a newer learner would hold them (half the mastery,
// no sessions yet). Run after `npm run demo:export`:  npm run demo:ml-starter
import { readFileSync, writeFileSync } from "node:fs";

const src = JSON.parse(readFileSync("public/demo/lumen-demo.json", "utf8"));
const out = "public/demo/lumen-ml-starter.json";

const round = (x) => Math.round(x * 100) / 100;
const keep = new Set(src.graph.concepts.filter((c) => c.subject === "ai").map((c) => c.id));
const fresh = (c) => ({
  ...c,
  mastery: round(c.mastery * 0.5),
  confidence: round(c.confidence * 0.6),
  due_for_review: false,
});

const concepts = src.graph.concepts.filter((c) => keep.has(c.id)).map(fresh);
const byId = new Map(concepts.map((c) => [c.id, c]));
const edges = src.graph.edges.filter((e) => keep.has(e.source) && keep.has(e.target));
const misconceptions = src.graph.misconceptions.filter((m) => keep.has(m.concept_id));
for (const c of concepts) c.unresolved_misconception_count = misconceptions.filter((m) => m.concept_id === c.id && !m.resolved).length;

const prereqs = (id) => edges.filter((e) => e.edge_type === "PREREQUISITE_OF" && e.target === id).map((e) => byId.get(e.source).name);
const unlocks = (id) => edges.filter((e) => e.edge_type === "PREREQUISITE_OF" && e.source === id).map((e) => byId.get(e.target).name);

const details = {};
for (const c of concepts) {
  const d = src.details[c.id];
  details[c.id] = {
    ...d,
    concept: c,
    bridges: d.bridges.filter((b) => keep.has(b.id)).map((b) => ({ ...b, mastery: byId.get(b.id).mastery })),
    checks: [],
    sessions: [],
    misconceptions: d.misconceptions,
    prerequisites: prereqs(c.id),
    unlocks: unlocks(c.id),
  };
}

const paths = {};
for (const c of concepts) {
  const p = src.paths[c.id];
  paths[c.id] = {
    ...p,
    target_mastery: c.mastery,
    steps: p.steps.filter((s) => keep.has(s.id)).map((s) => ({ ...s, mastery: byId.get(s.id).mastery })),
    highlighted_node_ids: p.highlighted_node_ids.filter((id) => keep.has(id)),
    highlighted_edges: p.highlighted_edges.filter(([a, b]) => keep.has(a) && keep.has(b)),
  };
}

const pack = {
  graph: { concepts, edges, misconceptions, sessions: [], store_path: ":memory:" },
  recall: {
    last_session: null,
    unresolved_misconceptions: src.recall.unresolved_misconceptions
      .filter((m) => keep.has(m.root_concept_id))
      .map((m) => ({ ...m, blocked_concepts: m.blocked_concepts.filter((n) => concepts.some((c) => c.name === n)) })),
    due_concepts: [],
  },
  details,
  paths,
  notes: [],
};

writeFileSync(out, JSON.stringify(pack, null, 1) + "\n");
console.log(`${out}: ${concepts.length} ideas, ${edges.length} links, ${misconceptions.length} misconceptions`);

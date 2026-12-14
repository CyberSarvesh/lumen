import { describe, expect, it } from "vitest";
import type { ConceptNode, FullGraphResponse } from "../../types/lumen";
import { suggestStarts } from "../starts";

const idea = (id: string, over: Partial<ConceptNode> = {}): ConceptNode => ({
  id,
  name: id,
  subject: "maths",
  description: "",
  mastery: 0.1,
  confidence: 0.1,
  importance: 0.5,
  last_reviewed: "",
  next_review: "",
  due_for_review: false,
  unresolved_misconception_count: 0,
  ...over,
});

const graph = (over: Partial<FullGraphResponse>): FullGraphResponse => ({
  concepts: [],
  misconceptions: [],
  edges: [],
  sessions: [],
  store_path: "",
  ...over,
});

const mixup = (concept_id: string, resolved = false) => ({
  id: `m-${concept_id}`,
  concept_id,
  concept_name: concept_id,
  statement: "wrong idea",
  first_seen: "",
  resolved,
});

describe("suggestStarts", () => {
  it("has nothing to offer an empty map", () => {
    expect(suggestStarts(graph({}))).toEqual([]);
  });

  it("puts a misconception first, then a fading idea, then what is ready", () => {
    const starts = suggestStarts(
      graph({
        concepts: [
          idea("slope", { mastery: 0.9 }),
          idea("derivative", { importance: 0.9 }),
          idea("limit", { mastery: 0.8, due_for_review: true }),
          idea("chain", { importance: 0.7 }),
          idea("later"),
        ],
        misconceptions: [mixup("derivative")],
        edges: [{ id: "e1", source: "chain", target: "later", edge_type: "PREREQUISITE_OF" }],
      })
    );
    expect(starts.map((s) => [s.kind, s.conceptId])).toEqual([
      ["mixup", "derivative"],
      ["fading", "limit"],
      ["ready", "chain"],
    ]);
  });

  it("ignores cleared misconceptions and never offers an idea twice", () => {
    const starts = suggestStarts(
      graph({
        concepts: [idea("a", { due_for_review: true }), idea("b")],
        misconceptions: [mixup("b", true)],
      })
    );
    expect(starts.map((s) => s.conceptId)).toEqual(["a", "b"]);
  });
});

import { describe, expect, it } from "vitest";
import { addLearnerConcept, conceptId, removeLearnerConcept, unmappedLinks, whyItStays } from "../growMap";
import type { ConceptNode, FullGraphResponse } from "../../types/lumen";

const c = (id: string, name: string, mastery = 0.5): ConceptNode => ({
  id,
  name,
  subject: "maths",
  description: "",
  mastery,
  confidence: 0.5,
  importance: 0.5,
  last_reviewed: "",
  next_review: "",
  due_for_review: false,
  unresolved_misconception_count: 0,
});
const g: FullGraphResponse = {
  concepts: [c("derivative", "Derivative", 0.6), c("momentum", "Old momentum id")],
  misconceptions: [],
  edges: [],
  sessions: [],
  store_path: "",
};

describe("notes grow the map", () => {
  it("finds the links that aren't ideas yet", () => {
    expect(unmappedLinks(["derivative", "Momentum", "Slope"], g.concepts)).toEqual(["Momentum", "Slope"]);
  });

  it("makes unique ids", () => {
    expect(conceptId("Momentum!", new Set(["momentum"]))).toBe("momentum-2");
    expect(conceptId("∂", new Set())).toBe("idea");
  });

  it("adds a faint idea resting on what was chosen, and never overwrites", () => {
    const out = addLearnerConcept(g, "Momentum", "ai", ["derivative"]);
    const m = out.concepts.find((x) => x.name === "Momentum")!;
    expect(m.id).toBe("momentum-2");
    expect(m.mastery).toBeLessThan(0.1);
    expect(out.edges).toEqual([expect.objectContaining({ source: "derivative", target: "momentum-2", edge_type: "PREREQUISITE_OF" })]);
    expect(out.concepts.find((x) => x.id === "derivative")!.mastery).toBe(0.6);
    expect(() => addLearnerConcept(g, "DERIVATIVE", "maths", [])).toThrow(/already on your map/);
    expect(() => addLearnerConcept(g, "Nesterov", "ai", ["nope"])).toThrow();
    expect(() => addLearnerConcept(g, "Nesterov", "chemistry", [])).toThrow();
  });

  it("takes back only your own ideas, and only those nothing rests on", () => {
    expect(whyItStays(g, "derivative")).toMatch(/came with your map/);
    expect(() => removeLearnerConcept(g, "derivative")).toThrow();

    const a = addLearnerConcept(g, "Adam", "ai", ["derivative"]);
    const b = addLearnerConcept(a, "AdamW", "ai", ["adam"]);
    expect(whyItStays(b, "adam")).toBe("AdamW now rests on Adam, so it stays");

    const back = removeLearnerConcept(removeLearnerConcept(b, "adamw"), "adam");
    expect(back.concepts.map((x) => x.id)).toEqual(g.concepts.map((x) => x.id));
    expect(back.edges).toEqual(g.edges);
  });
});

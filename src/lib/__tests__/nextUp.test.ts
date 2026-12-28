import { describe, expect, it } from "vitest";
import type { ConceptNode } from "../../types/lumen";
import { analyse, nextUp } from "../graphMath";

const idea = (id: string, mastery: number, importance = 0.5) => ({ id, name: id, subject: "maths", mastery, importance }) as ConceptNode;
const rests = (source: string, target: string) => ({ id: `${source}-${target}`, source, target, edge_type: "PREREQUISITE_OF" });

describe("nextUp", () => {
  const a = analyse(
    [idea("known", 0.9), idea("small", 0.1, 0.4), idea("big", 0.1, 0.8), idea("start", 0.1, 1), idea("far", 0.1, 1)],
    [rests("known", "small"), rests("known", "big"), rests("big", "far")]
  );
  const names = (...x: Parameters<typeof nextUp>) => nextUp(...x).map((c) => c.id);

  it("puts what builds on something known before a fresh start, and leaves out what isn't ready", () => {
    expect(names(a)).toEqual(["big", "small", "start"]);
  });

  it("keeps to a few, and to what is on show", () => {
    expect(names(a, 1)).toEqual(["big"]);
    expect(names(a, 3, new Set(["small", "known"]))).toEqual(["small"]);
  });
});

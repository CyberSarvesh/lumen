import { describe, expect, it } from "vitest";
import type { ConceptNode, GraphEdge } from "../../types/lumen";
import { analyse } from "../graphMath";
import { clearAt, lastShadow, liftLength, liftOf, shadowLeft } from "../lift";

const idea = (id: string) => ({ id, name: id, subject: "maths", mastery: 0.3, importance: 0.5 }) as ConceptNode;
const rests = (source: string, target: string): GraphEdge => ({ id: `${source}-${target}`, source, target, edge_type: "PREREQUISITE_OF" });
const mix = (id: string, concept_id: string, resolved = false) => ({ id, concept_id, concept_name: "", statement: "", first_seen: "", resolved });

describe("a shadow lifting", () => {
  const lift = liftOf(analyse(["a", "b", "c", "other"].map(idea), [rests("a", "b"), rests("b", "c")]), "a", 1);

  it("reaches what rests on the idea, and nothing else", () => {
    expect([...lift.reach]).toEqual([["b", 1], ["c", 2]]);
  });

  it("clears the idea itself first, then outwards, and ends", () => {
    expect(shadowLeft(0, 0)).toBe(1);
    expect(shadowLeft(0, clearAt(0))).toBe(0);
    expect(shadowLeft(2, clearAt(0))).toBeGreaterThan(shadowLeft(1, clearAt(0)));
    expect(shadowLeft(2, liftLength(lift))).toBe(0);
  });

  it("ends for an idea nothing rests on", () => {
    expect(liftLength({ ...lift, reach: new Map() })).toBe(clearAt(0));
  });

  it("waits until the last mix-up on an idea is cleared", () => {
    expect(lastShadow([mix("1", "a"), mix("2", "a")], "1", "a")).toBe(false);
    expect(lastShadow([mix("1", "a"), mix("2", "a", true), mix("3", "b")], "1", "a")).toBe(true);
  });
});

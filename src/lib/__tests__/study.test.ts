import { describe, expect, it } from "vitest";
import { compare } from "../study";
import type { ConceptNode, FullGraphResponse, StudyFile, StudyIdea } from "../../types/lumen";

const c = (id: string, mastery: number, mixups = 0): ConceptNode => ({
  id, name: id.toUpperCase(), subject: "maths", description: "", mastery, confidence: 0, importance: 0.5,
  last_reviewed: "", next_review: "", due_for_review: false, unresolved_misconception_count: mixups,
});
const graph = (concepts: ConceptNode[], links: [string, string][] = []) =>
  ({ concepts, edges: links.map(([source, target]) => ({ id: `${source}${target}`, source, target, edge_type: "PREREQUISITE_OF" })) }) as unknown as FullGraphResponse;
const file = (ideas: StudyIdea[]): StudyFile => ({ name: "Asha", made: "2026-12-26", ideas, problems: [] });
const i = (id: string, lit: number, more: Partial<StudyIdea> = {}): StudyIdea => ({ name: id.toUpperCase(), subject: "maths", lit, on_map: id, ...more });
const ids = (l: { id: string }[]) => l.map((x) => x.id);

describe("study together", () => {
  it("never takes an idea left out of their file for one they don't know", () => {
    const r = compare(graph([c("a", 0.9), c("b", 0.9), c("d", 0.1)]), file([i("a", 0.1)]));
    expect(ids(r.groups.you)).toEqual(["a"]);
    expect(ids(r.groups.unshared)).toEqual(["b", "d"]);
    expect(ids(r.youTeach)).toEqual(["a"]);
    expect(r.together).toEqual([]);
  });

  it("keeps their ideas apart from yours, links and all", () => {
    const r = compare(graph([c("a", 0.9), c("b", 0.2)]), file([i("a", 0.7), i("b", 0.2, { rests_on: ["A"] }), i("x", 0.8, { on_map: undefined, rests_on: ["A"] })]));
    expect(ids(r.groups.both)).toEqual(["a"]);
    expect(r.theyTeach).toMatchObject([{ id: "their:X", mine: null, theirs: 0.8 }]);
    // B on A is between two of your own ideas, so your map decides.
    expect(r.edges.map((e) => [e.source, e.target])).toEqual([["a", "their:X"]]);
    expect(ids(r.together)).toEqual(["b"]);
    expect(r.shared).toBe(2);
  });

  it("puts what the learner is ready for first, then the widest gap", () => {
    const mine = graph([c("base", 0.9), c("far", 0.95), c("near", 0.7), c("wide", 0.95), c("under", 0.9)], [["base", "near"], ["base", "wide"], ["under", "far"]]);
    const r = compare(mine, file([i("base", 0.9), i("near", 0.5), i("wide", 0.1), i("far", 0), i("under", 0.2)]));
    expect(ids(r.youTeach)).toEqual(["wide", "under", "near", "far"]);
  });

  it("offers ideas on your own map before ones that aren't", () => {
    const r = compare(graph([c("a", 0.6)]), file([i("x", 1, { on_map: undefined }), i("a", 0.7)]));
    expect(ids(r.theyTeach)).toEqual(["a", "their:X"]);
  });

  it("doesn't have you teach something you have mixed up", () => {
    const r = compare(graph([c("a", 0.9, 1)]), file([i("a", 0.1)]));
    expect([ids(r.groups.you), r.youTeach]).toEqual([["a"], []]);
  });

  it("reads the same from both sides", () => {
    const [m, t] = [{ a: 0.9, b: 0.2, d: 0.7, e: 0.1 }, { a: 0.1, b: 0.8, d: 0.9, e: 0.3 }];
    const side = (x: Record<string, number>, y: Record<string, number>) =>
      compare(graph(Object.entries(x).map(([k, v]) => c(k, v))), file(Object.entries(y).map(([k, v]) => i(k, v))));
    const [one, two] = [side(m, t), side(t, m)];
    expect(ids(one.groups.you)).toEqual(ids(two.groups.them));
    expect(ids(one.youTeach)).toEqual(ids(two.theyTeach));
    expect(ids(one.together)).toEqual(ids(two.together));
  });
});

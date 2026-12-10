import { describe, expect, it } from "vitest";
import { normalizeSteps } from "../steps";

const last = <T,>(a: T[]) => a[a.length - 1];
const sorted = (a: number[]) => [...a].sort((x, y) => x - y);

describe("step-by-step sorting", () => {
  const input = [5, 2, 9, 1, 7, 3, 8, 4, 6, 2];
  for (const algorithm of ["bubble", "insertion", "selection", "merge", "quick"]) {
    it(`${algorithm} sort ends sorted, keeps every number, and explains each step`, () => {
      const s = normalizeSteps({ algorithm, values: input });
      expect(s.mode).toBe("bars");
      expect(s.frames.length).toBeGreaterThan(5);
      expect(last(s.frames).values).toEqual(sorted(input));
      for (const f of s.frames) {
        expect(f.note.length).toBeGreaterThan(0);
        expect(f.values!.length).toBe(input.length);
        // Insertion and merge briefly hold a copy while numbers shift.
        if (algorithm !== "insertion" && algorithm !== "merge") expect(sorted(f.values!)).toEqual(sorted(input));
      }
      expect(Object.keys(last(s.frames).marks ?? {}).length).toBe(input.length);
    });
  }

  it("a random list is the same each time", () => {
    const a = normalizeSteps({ algorithm: "bubble", n: 8, seed: 2 });
    const b = normalizeSteps({ algorithm: "bubble", n: 8, seed: 2 });
    expect(a.frames[0].values).toEqual(b.frames[0].values);
  });
});

describe("binary search", () => {
  it("finds a number", () => {
    const s = normalizeSteps({ algorithm: "binary", values: [9, 1, 5, 3, 7, 11, 13], target: 11 });
    const f = last(s.frames);
    expect(Object.values(f.marks!)).toContain("found");
    expect(f.values![Number(Object.keys(f.marks!)[0])]).toBe(11);
  });
  it("says so when it is missing", () => {
    const s = normalizeSteps({ algorithm: "binary", values: [1, 3, 5, 7], target: 4 });
    expect(last(s.frames).note).toMatch(/not in the list/);
  });
});

describe("graph search", () => {
  const graph = { nodes: ["A", "B", "C", "D"], edges: [["A", "B", 1], ["B", "C", 2], ["A", "C", 5], ["C", "D", 1]] };
  it("breadth-first visits the nearest first", () => {
    const s = normalizeSteps({ algorithm: "bfs", ...graph, start: "A" });
    const visits = s.frames.map((f) => /^Visit (\w)/.exec(f.note)?.[1]).filter(Boolean);
    expect(visits).toEqual(["A", "B", "C", "D"]);
  });
  it("depth-first goes deep first", () => {
    const s = normalizeSteps({ algorithm: "dfs", ...graph, start: "A" });
    const visits = s.frames.map((f) => /^Visit (\w)/.exec(f.note)?.[1]).filter(Boolean);
    expect(visits[1]).toBe("B");
    expect(visits.length).toBe(4);
  });
  it("Dijkstra finds the shorter way round (A to C is 3, not 5)", () => {
    const s = normalizeSteps({ algorithm: "dijkstra", ...graph, start: "A" });
    expect(last(s.frames).labels).toEqual({ A: "0", B: "1", C: "3", D: "4" });
  });
  it("highlights the path to a goal", () => {
    const s = normalizeSteps({ algorithm: "dijkstra", ...graph, start: "A", goal: "D" });
    const f = last(s.frames);
    expect(f.nodes!.D).toBe("path");
    expect(f.edges!["B>C"]).toBe("path");
    expect(f.note).toMatch(/shortest distance is 4/);
  });
  it("works with no graph given", () => {
    expect(last(normalizeSteps({ algorithm: "dijkstra", goal: "F" }).frames).note).toMatch(/shortest distance is/);
  });
});

describe("custom frames and mistakes", () => {
  it("shows the tutor's own frames", () => {
    const s = normalizeSteps({ frames: [{ note: "one", values: [1, 2, 3], marks: { 1: "compare" } }, { note: "two", values: [3, 2, 1], highlight: [0] }] });
    expect(s.mode).toBe("bars");
    expect(s.frames[1].marks).toEqual({ 0: "compare" });
  });
  it("shows a network too", () => {
    const s = normalizeSteps({ nodes: ["in", "hid", "out"], edges: [["in", "hid"], ["hid", "out"]], frames: [{ note: "x", nodes: { in: "current" } }, { note: "y", nodes: { hid: "current" }, labels: { hid: "0.7" } }] });
    expect(s.mode).toBe("graph");
    expect(s.graph!.nodes).toEqual(["in", "hid", "out"]);
  });
  it("catches mistakes", () => {
    expect(() => normalizeSteps({})).toThrow(/algorithm/);
    expect(() => normalizeSteps({ algorithm: "custom" })).toThrow(/frames/);
    expect(() => normalizeSteps({ algorithm: "bubble", values: Array.from({ length: 50 }, (_, i) => i) })).toThrow(/Too many values/);
    expect(() => normalizeSteps({ algorithm: "bfs", start: "Z" })).toThrow(/isn't one of the nodes/);
    expect(() => normalizeSteps({ frames: [{ note: "n" }] })).toThrow(/values/);
  });
});

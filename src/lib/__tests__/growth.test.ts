import { describe, expect, it } from "vitest";
import type { ConceptNode, MasteryPoint } from "../../types/lumen";
import { dayLabel, growthOf, masteriesAfter, stepMs } from "../growth";

const idea = (id: string, mastery: number, last_reviewed: string, learned?: number) =>
  ({ id, name: id.toUpperCase(), mastery, last_reviewed, learned }) as ConceptNode;
const point = (concept_id: string, mastery: number, delta: number, at: string): MasteryPoint => ({
  concept_id,
  mastery,
  delta,
  at,
  source: "check",
  evidence: "",
});

describe("growthOf", () => {
  it("plays recorded changes in order, from what they started at", () => {
    const g = growthOf(
      [idea("slope", 0.7, "2026-12-04")],
      [point("slope", 0.7, 0.2, "2026-12-04T10:00:00Z"), point("slope", 0.5, 0.3, "2026-12-02T10:00:00Z")]
    );
    expect(g.start.get("slope")).toBeCloseTo(0.2);
    expect(g.steps.map((s) => s.mastery)).toEqual([0.5, 0.7]);
  });

  it("lights an idea with no record once, on its last review, as it was then", () => {
    const g = growthOf([idea("limit", 0.4, "2026-11-20", 0.8)], []);
    expect(g.start.get("limit")).toBe(0);
    expect(g.steps).toEqual([{ id: "limit", name: "LIMIT", at: "2026-11-20", mastery: 0.8 }]);
  });

  it("leaves ideas nobody has learned dark, and undated ones as they are", () => {
    const g = growthOf([idea("new", 0, "2026-12-01"), idea("undated", 0.6, "")], []);
    expect(g.steps).toEqual([]);
    expect(masteriesAfter(g, 5)).toEqual(new Map([["new", 0], ["undated", 0.6]]));
  });

  it("lights foundations first within a day", () => {
    const depth = { function: 0, slope: 1, derivative: 2 } as Record<string, number>;
    const g = growthOf(
      ["derivative", "function", "slope"].map((id) => idea(id, 0.5, "2026-12-01")),
      [],
      (id) => depth[id]
    );
    expect(g.steps.map((s) => s.id)).toEqual(["function", "slope", "derivative"]);
  });
});

describe("masteriesAfter", () => {
  const g = growthOf([idea("a", 0.5, "2026-12-01"), idea("b", 0.9, "2026-12-02")], []);
  it("applies only the steps so far, and never changes the history", () => {
    expect([...masteriesAfter(g, 1).values()]).toEqual([0.5, 0]);
    expect([...masteriesAfter(g, 2).values()]).toEqual([0.5, 0.9]);
    expect([...masteriesAfter(g, 0).values()]).toEqual([0, 0]);
  });
});

describe("pace and dates", () => {
  it("keeps a step between a blur and a crawl", () => {
    expect(stepMs(1)).toBe(650);
    expect(stepMs(60)).toBe(150);
    expect(stepMs(5000)).toBe(70);
  });
  it("reads a bare date as that day, and names the year only when it differs", () => {
    const now = new Date(2026, 11, 25);
    expect(dayLabel("2026-11-28", now)).toMatch(/28/);
    expect(dayLabel("2026-11-28", now)).not.toMatch(/2026/);
    expect(dayLabel("2025-11-28", now)).toMatch(/2025/);
    expect(dayLabel("soon", now)).toBe("");
  });
});

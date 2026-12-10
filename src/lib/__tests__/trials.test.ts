import { describe, expect, it } from "vitest";
import { Trials, normalizeTrials } from "../trials";

const make = (raw: Record<string, unknown>) => new Trials(normalizeTrials(raw));

describe("random trials", () => {
  it("coins: the average number of heads is n times p", () => {
    const t = make({ experiment: "coin", n: 10, p: 0.3 });
    t.run(20000);
    expect(t.mean()).toBeGreaterThan(2.9);
    expect(t.mean()).toBeLessThan(3.1);
  });

  it("dice: two dice sum to 7 most often, and the exact answer adds up to 1", () => {
    const t = make({ experiment: "dice", n: 2, sides: 6 });
    const th = t.theory() as { kind: "pmf"; p: Map<number, number> };
    expect(th.p.get(7)).toBeCloseTo(6 / 36);
    expect([...th.p.values()].reduce((a, b) => a + b, 0)).toBeCloseTo(1);
    t.run(30000);
    let best = 0;
    let bestN = 0;
    for (const [k, c] of t.tally) if (c > bestN) ((best = k), (bestN = c));
    expect(best).toBe(7);
  });

  it("averages of random numbers pile up into a narrow bell around one half", () => {
    const t = make({ experiment: "mean", n: 12 });
    t.run(20000);
    expect(t.mean()).toBeCloseTo(0.5, 2);
    expect(t.std()).toBeCloseTo(Math.sqrt(1 / (12 * 12)), 2);
  });

  it("random walk: spread grows like the square root of the steps", () => {
    const t = make({ experiment: "walk", n: 100 });
    t.run(20000);
    expect(t.std()).toBeGreaterThan(9);
    expect(t.std()).toBeLessThan(11);
  });

  it("birthday: 23 people share a birthday about half the time", () => {
    const t = make({ experiment: "birthday", n: 23 });
    t.run(20000);
    expect(t.matches / t.n).toBeGreaterThan(0.48);
    expect(t.matches / t.n).toBeLessThan(0.53);
    expect((t.theory() as { value: number }).value).toBeCloseTo(0.5073, 3);
  });

  it("Monty Hall: switching wins two times in three", () => {
    const t = make({ experiment: "monty" });
    t.run(30000);
    expect(t.switchWins / t.n).toBeGreaterThan(0.65);
    expect(t.switchWins / t.n).toBeLessThan(0.68);
    expect(t.stayWins + t.switchWins).toBe(t.n);
  });

  it("darts find pi", () => {
    const t = make({ experiment: "pi" });
    t.run(60000);
    expect(Math.abs((4 * t.inside) / t.n - Math.PI)).toBeLessThan(0.05);
  });

  it("custom: u + v has mean 1", () => {
    const t = make({ experiment: "custom", expr: "u + v" });
    t.run(20000);
    expect(t.mean()).toBeCloseTo(1, 1);
    expect(t.histogram(10).counts.reduce((a, b) => a + b, 0)).toBe(t.samples.length);
  });

  it("is the same every run, and a changed setting starts over", () => {
    const a = make({ experiment: "coin", n: 5 });
    const b = make({ experiment: "coin", n: 5 });
    a.run(100);
    b.run(100);
    expect([...a.tally]).toEqual([...b.tally]);
    a.setValue("n", 8);
    expect(a.n).toBe(0);
  });

  it("reads mistakes plainly", () => {
    expect(() => normalizeTrials({})).toThrow(/experiment/);
    expect(() => normalizeTrials({ experiment: "custom" })).toThrow(/expr/);
    expect(() => normalizeTrials({ experiment: "custom", expr: "foo(" })).toThrow(/Can't read/);
    expect(() => normalizeTrials({ experiment: "coin", sliders: [{ name: "q" }] })).toThrow(/"n", "p"/);
  });
});

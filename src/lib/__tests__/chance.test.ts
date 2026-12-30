import { describe, expect, it } from "vitest";
import { act, chanceOf, FACES, KINDS, MOST, start, toss, type State } from "@components/chance_lab/model";

const thrown = (kind: string, times: number) => act(act(start(), "set_experiment", { kind }, true), "throw_it", { times }, true);
const heads = (s: State) => (s.counts[1] ?? 0) / s.thrown;

describe("chance", () => {
  it("has chances that add up to one, and comes close to them", () => {
    for (const kind of KINDS) {
      expect(FACES[kind].reduce((a, f) => a + chanceOf(kind, f), 0)).toBeCloseTo(1, 9);
      const s = thrown(kind, 10_000);
      for (const f of FACES[kind]) expect(Math.abs((s.counts[f] ?? 0) / s.thrown - chanceOf(kind, f))).toBeLessThan(0.015);
    }
  });

  it("comes out the same however it is watched, and anew after starting again", () => {
    let slow = start();
    for (let i = 0; i < 50; i++) slow = toss(slow, 7);
    const { left: _, shares: __, ...a } = slow;
    expect(toss(start(), 350)).toMatchObject(a);
    expect(toss(act(start(), "clear_throws", {}, false), 350).counts).not.toEqual(slow.counts);
  });

  it("has no memory, over many starts", () => {
    let [h, t] = [0, 0];
    for (let seed = 100; seed < 140; seed++) {
      const { after } = toss({ ...start(), seed }, 5000);
      h += after.heads;
      t += after.tails;
    }
    expect(h + t).toBeGreaterThan(5000);
    expect(Math.abs(h / (h + t) - 0.5)).toBeLessThan(0.02);
  });

  it("stops somewhere", () => {
    let s: State = { ...start(), thrown: MOST - 3, left: 10 };
    s = toss(s, 10);
    expect(s).toMatchObject({ thrown: MOST, left: 0 });
    expect(toss({ ...s, left: 5 }, 5).left).toBe(0);
  });
});

describe("what the lesson and the guesses say about it", () => {
  it("holds", () => {
    const s = thrown("coin", 5000);
    expect(s.after).toEqual({ heads: 84, tails: 85 });
    expect(Math.abs(heads(s) - 0.5)).toBeLessThan(0.01);
    expect(heads(thrown("coin", 10))).toBeCloseTo(0.7, 9);
    const lead = (x: State) => x.counts[1] - x.counts[0];
    expect([lead(thrown("coin", 10)), lead(s)]).toEqual([4, 52]);
    // The hundred shown does have five heads in a row, near enough the end to be seen.
    const hundred = thrown("coin", 100);
    expect(hundred.after).toEqual({ heads: 0, tails: 2 });
    expect(hundred.last.join("")).toMatch(/11111./);
    // A run of five heads in 100 flips, worked out exactly.
    let runs = [1, 0, 0, 0, 0, 0];
    for (let i = 0; i < 100; i++) runs = [runs.slice(0, 5).reduce((a, p) => a + p / 2, 0), ...runs.slice(0, 4).map((p) => p / 2), runs[5] + runs[4] / 2];
    expect(Math.round(runs[5] * 100)).toBe(81);
    // Six or more heads in ten: 386 ways of 1024.
    expect(386 / 1024).toBeGreaterThan(1 / 3);
    const dice = thrown("two_dice", 2000).counts;
    expect(Math.max(...Object.values(dice))).toBe(dice[7]);
  });
});

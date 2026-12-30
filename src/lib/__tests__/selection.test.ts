import { describe, expect, it } from "vitest";
import { act, breed, hunt, HOW_MANY, MOST_ROUNDS, start, type State } from "@components/selection_lab/model";

const run = (o: { ground?: string; birds?: boolean; variety?: boolean }, count: number) =>
  [
    ["set_variety", { on: o.variety ?? true }],
    ["set_ground", { shade: o.ground ?? "dark" }],
    ["set_birds", { on: o.birds ?? true }],
    ["pass_generations", { count }],
  ].reduce<State>((s, [a, args]) => act(s, a as string, args as Record<string, unknown>, true), start());
const shade = (s: State) => s.means.at(-1)!;

describe("natural selection", () => {
  it("never changes a beetle's colour", () => {
    let s = act(start(), "set_ground", { shade: "dark" }, false);
    const born = new Map(s.beetles.map((b) => [b.id, b.shade]));
    for (let i = 0; i < 20; i++) {
      s = breed(hunt(s));
      expect(s.beetles).toHaveLength(HOW_MANY);
      for (const b of s.beetles) {
        if (born.has(b.id)) expect(b.shade).toBe(born.get(b.id));
        else born.set(b.id, b.shade);
      }
    }
  });

  it("matches the ground, by way of the birds and the differences", () => {
    expect(shade(start())).toBeLessThan(0.3);
    expect(shade(run({}, 25))).toBeGreaterThan(0.75);
    expect(shade(run({ ground: "light" }, 25))).toBeLessThan(0.2);
    expect(shade(run({ variety: false }, 30))).toBeCloseTo(shade(start()), 1);
    expect(new Set(run({ variety: false }, 30).beetles.map((b) => b.shade)).size).toBe(1);
    expect(shade(run({ birds: false }, 25))).toBeLessThan(0.4);
  });

  it("backs up the lesson", () => {
    const end = run({}, 30);
    expect(shade(end)).toBeGreaterThan(0.75);
    // Darker than any at the start; none of those is left.
    expect(shade(end)).toBeGreaterThan(Math.max(...start().beetles.map((b) => b.shade)));
    // "Birds take most of them every time" when all are alike and light.
    expect(hunt(run({ variety: false }, 29)).caught!.length).toBeGreaterThan(HOW_MANY / 2);
  });

  it("stops somewhere", () => {
    expect(run({}, 60).round).toBe(MOST_ROUNDS);
    expect(act(run({}, 60), "pass_generations", { count: 5 }, true).round).toBe(MOST_ROUNDS);
  });
});

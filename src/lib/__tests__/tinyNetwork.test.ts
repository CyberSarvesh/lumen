import { describe, expect, it } from "vitest";
import { dotsFor, guess, LAYOUTS, learn, MOST_NEURONS, MOST_PASSES, newNet, wrong } from "@components/tiny_network/model";

import { act, start } from "@components/tiny_network/state";
import { moreTraining } from "../written/moreTraining";

const after = (layout: (typeof LAYOUTS)[number], neurons: number, passes: number) => {
  const { seen, unseen } = dotsFor(layout);
  const net = learn(newNet(neurons), seen, passes);
  return { seen: wrong(net, seen), unseen: wrong(net, unseen) };
};

describe("the tiny network", () => {
  it("finds a straight line by itself", () => {
    expect(after("sides", 0, 200)).toEqual({ seen: 0, unseen: 0 });
  });

  it("needs neurons for anything a line can't split", () => {
    for (const layout of ["ring", "corners"] as const) {
      expect(after(layout, 0, 3000).unseen).toBeGreaterThan(0.25);
      expect(after(layout, 8, 800).unseen).toBeLessThan(0.05);
    }
  });

  it("gets better on its own dots and worse on new ones when they are messy", () => {
    const [early, late] = [after("messy", 8, 20), after("messy", 8, 400)];
    expect(late.seen).toBe(0);
    expect(early.seen).toBeGreaterThan(0.2);
    expect(late.unseen - early.unseen).toBeGreaterThan(0.08);
  });

  it("learns by the right slopes", () => {
    // One pass moves every weight against its slope, measured here by nudging it.
    const { seen } = dotsFor("ring");
    for (const h of [0, 3]) {
      const net = newNet(h);
      const loss = (w: Float64Array) =>
        seen.reduce((a, d) => {
          const p = guess({ ...net, w }, d.x, d.y);
          return a - Math.log(d.kind ? p : 1 - p) / seen.length;
        }, 0);
      const { m } = learn(net, seen, 1);
      net.w.forEach((_, i) => {
        const nudge = (by: number) => loss(net.w.map((v, k) => (k === i ? v + by : v)));
        expect(m[i] / 0.1).toBeCloseTo((nudge(1e-5) - nudge(-1e-5)) / 2e-5, 5);
      });
    }
  });

  it("goes the same way in one go or many, and stops somewhere", () => {
    const { seen } = dotsFor("messy");
    const step = learn(learn(newNet(4), seen, 30), seen, 70);
    expect(step.w).toEqual(learn(newNet(4), seen, 100).w);
    const end = learn(newNet(MOST_NEURONS), seen, MOST_PASSES + 50);
    expect(end.passes).toBe(MOST_PASSES);
    expect(end.w.every(Number.isFinite)).toBe(true);
  });

  it("learns nothing from no dots", () => {
    const net = newNet(3);
    expect(learn(net, [], 100)).toBe(net);
    expect(wrong(net, [])).toBe(0);
  });
});

describe("what the lesson says about it", () => {
  it("holds", () => {
    const does = (s: ReturnType<typeof start>, action: string, args = {}) => act(s, action, args, true);
    const begun = moreTraining.steps[0].show!.reduce((s, a) => does(s, a.action, a.args), start());
    const at = (s: typeof begun) => s.history.at(-1)!;
    expect(at(begun).passes).toBe(20);
    expect(Math.round(at(begun).unseen! * 100)).toBe(19);
    const long = does(begun, "train", { passes: 400 });
    expect(at(long).seen).toBe(0);
    expect(at(long).unseen).toBeGreaterThan(0.28);
    expect(at(long).unseen).toBeLessThan(0.32);
    // With no neurons: the same at every length of training, once it has begun.
    const plain = does(does(long, "set_neurons", { count: 0 }), "train", { passes: 420 });
    expect(Math.round(at(plain).unseen! * 100)).toBe(19);
    for (const h of plain.history.filter((x) => x.passes > 100)) {
      expect(h.unseen).toBeLessThan(0.21);
      expect(h.seen).toBeGreaterThan(0);
    }
    // "About one in seven": counted over all the dots.
    const all = [...begun.dots, ...begun.unseen];
    const odd = all.filter((d) => (d.y > 0.6 * d.x ? 1 : 0) !== d.kind).length / all.length;
    expect(odd).toBeGreaterThan(0.11);
    expect(odd).toBeLessThan(0.18);
  });
});

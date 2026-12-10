import { describe, expect, it } from "vitest";
import { Particles, normalizeParticles } from "../particles";

const make = (raw: Record<string, unknown>) => new Particles(normalizeParticles(raw));

describe("particles", () => {
  it("keeps every particle inside the box", () => {
    const p = make({ box: [10, 6], groups: [{ n: 60, speed: 4 }] });
    for (let i = 0; i < 200; i++) p.advance(0.05);
    for (let i = 0; i < p.n; i++) {
      expect(p.x[i]).toBeGreaterThanOrEqual(0);
      expect(p.x[i]).toBeLessThanOrEqual(10);
      expect(p.y[i]).toBeGreaterThanOrEqual(0);
      expect(p.y[i]).toBeLessThanOrEqual(6);
    }
  });

  it("collisions keep the total energy (elastic)", () => {
    const p = make({ box: [10, 6], groups: [{ n: 50, speed: 3, m: 1 }, { n: 20, speed: 2, m: 4, r: 0.25 }] });
    const e0 = p.kinetic();
    for (let i = 0; i < 100; i++) p.advance(0.05);
    expect(Math.abs(p.kinetic() - e0) / e0).toBeLessThan(0.02);
  });

  it("two particles head-on swap their speeds", () => {
    const p = make({ box: [20, 10], groups: [{ n: 2, speed: 0 }], collide: true });
    p.x.set([5, 6]);
    p.y.set([5, 5]);
    p.vx.set([1, -1]);
    p.vy.set([0, 0]);
    p.advance(0.5);
    expect(p.vx[0]).toBeLessThan(0);
    expect(p.vx[1]).toBeGreaterThan(0);
    expect(Math.abs(p.momentum()[0])).toBeLessThan(1e-9);
  });

  it("a hotter gas pushes harder on the walls", () => {
    const cold = make({ box: [10, 6], groups: [{ n: 80, speed: 1 }] });
    const hot = make({ box: [10, 6], groups: [{ n: 80, speed: 1 }] });
    hot.setTemperature(3);
    for (let i = 0; i < 80; i++) (cold.advance(0.05), hot.advance(0.05));
    expect(hot.pressure).toBeGreaterThan(cold.pressure * 2);
    expect(hot.meanSpeed() / cold.meanSpeed()).toBeCloseTo(3, 0);
  });

  it("is the same every run for the same seed", () => {
    const a = make({ groups: [{ n: 20, speed: 2 }], seed: 3 });
    const b = make({ groups: [{ n: 20, speed: 2 }], seed: 3 });
    a.advance(1);
    b.advance(1);
    expect(Array.from(a.x)).toEqual(Array.from(b.x));
  });

  it("puts planets on circular orbits around a heavy centre", () => {
    const p = make({ box: [20, 20], central: { x: 10, y: 10, m: 40 }, walls: false, groups: [{ n: 6, r: 0.1, speed: 1, ring: [3, 6] }] });
    for (let i = 0; i < 200; i++) p.advance(0.05);
    for (let i = 0; i < p.n; i++) {
      const d = Math.hypot(p.x[i] - 10, p.y[i] - 10);
      expect(d).toBeGreaterThan(2.5);
      expect(d).toBeLessThan(6.6);
    }
  });

  it("reads mistakes plainly", () => {
    expect(() => normalizeParticles({})).toThrow(/groups/);
    expect(() => normalizeParticles({ groups: [{ n: 400 }, { n: 100 }] })).toThrow(/Too many/);
    expect(() => normalizeParticles({ groups: [{ n: 5 }], sliders: [{ name: "colour" }] })).toThrow(/temperature/);
    expect(() => normalizeParticles({ groups: [{ n: 200 }], pull: 1 })).toThrow(/up to 120/);
  });
});

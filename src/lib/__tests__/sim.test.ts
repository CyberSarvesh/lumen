import { describe, expect, it } from "vitest";
import { Sim, normalizeSim } from "../sim";

const run = (raw: Record<string, unknown>) => {
  const spec = normalizeSim(raw);
  const sim = new Sim(spec, Object.fromEntries(spec.params.map((p) => [p.name, p.value])));
  return { spec, sim };
};

describe("simulation engine", () => {
  it("throws a ball and lands where the physics says", () => {
    const { sim } = run({
      vars: { x: 0, y: 0, vx: "v*cos(a)", vy: "v*sin(a)" },
      rules: { x: "vx", y: "vy", vy: "-g" },
      params: [
        { name: "v", min: 1, max: 30, value: 20 },
        { name: "a", min: 0.1, max: 1.5, value: 0.7 },
        { name: "g", min: 1, max: 20, value: 9.8 },
      ],
      stopWhen: "-y",
      duration: 20,
    });
    sim.advance(0.5); // leave the ground first
    while (!sim.done) sim.advance(0.01);
    const range = (20 * 20 * Math.sin(1.4)) / 9.8;
    expect(sim.y[0]).toBeGreaterThan(range * 0.99);
    expect(sim.y[0]).toBeLessThan(range * 1.02);
  });

  it("keeps a spring's energy steady", () => {
    const { sim } = run({
      vars: { x: 1, v: 0 },
      rules: { x: "v", v: "-4*x" },
      derived: { energy: "0.5*v^2 + 2*x^2" },
      duration: 10,
    });
    const e0 = sim.values().energy;
    while (!sim.done) sim.advance(0.01);
    expect(Math.abs(sim.values().energy - e0)).toBeLessThan(1e-4);
  });

  it("decays exponentially", () => {
    const { sim } = run({ vars: { n: 100 }, rules: { n: "-0.5*n" }, duration: 2 });
    while (!sim.done) sim.advance(0.01);
    expect(sim.y[0]).toBeCloseTo(100 * Math.exp(-1), 3);
  });

  it("bounces off a floor and loses energy", () => {
    const { sim } = run({
      vars: { y: 5, v: 0 },
      rules: { y: "v", v: "-9.8" },
      walls: [{ var: "y", min: 0, vel: "v", bounce: 0.8 }],
      duration: 6,
    });
    let low = Infinity;
    let peak2 = 0;
    while (!sim.done) {
      sim.advance(0.005);
      low = Math.min(low, sim.y[0]);
      if (sim.t > 1.4) peak2 = Math.max(peak2, sim.y[0]);
    }
    expect(low).toBeGreaterThanOrEqual(-0.05);
    expect(peak2).toBeLessThan(5);
  });

  it("restarts only when a slider changes a starting value", () => {
    const { sim } = run({
      vars: { y: "h", v: 0 },
      rules: { y: "v", v: "-g" },
      params: [{ name: "h", min: 0, max: 5, value: 2 }, { name: "g", min: 1, max: 20, value: 9.8 }],
    });
    expect(sim.affectsStart("h", 3)).toBe(true);
    expect(sim.affectsStart("g", 3)).toBe(false);
  });

  it("stops with a message when the numbers blow up", () => {
    const { sim } = run({ vars: { x: 1 }, rules: { x: "x*x*x*x" }, dt: 0.1, duration: 50 });
    while (!sim.done) sim.advance(0.1);
    expect(sim.error).toMatch(/without limit/);
  });

  it("explains mistakes plainly", () => {
    expect(() => normalizeSim({})).toThrow(/vars/);
    expect(() => normalizeSim({ vars: { x: 0 }, rules: { x: "foo(" } })).toThrow(/Can't read the rule for x/);
    expect(() => normalizeSim({ vars: { x: 0 }, rules: { y: "1" } })).toThrow(/no var called "y"/);
    expect(() => normalizeSim({ vars: { t: 0 } })).toThrow(/time/);
    expect(() => normalizeSim({ vars: { e: 0 } })).toThrow(/maths word/);
    expect(() => normalizeSim({ vars: { x: 0 }, draw: [{ shape: "banana" }] })).toThrow(/Unknown shape/);
    expect(() => normalizeSim({ vars: { x: 0 }, dt: 0.0001, duration: 600 })).toThrow(/too many steps/);
  });

  it("never runs text as code", () => {
    expect(() => normalizeSim({ vars: { x: 0 }, rules: { x: "alert(1)" } })).toThrow();
    expect(() => normalizeSim({ vars: { x: 0 }, rules: { x: "constructor" } })).toThrow();
  });
});

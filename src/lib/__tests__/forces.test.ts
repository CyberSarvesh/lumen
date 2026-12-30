import { describe, expect, it } from "vitest";
import { solve, type ForcesSpec, type Result } from "../forces";
import { normalize } from "../visual";

const read = (v: object): ForcesSpec => {
  const r = normalize({ type: "forces", ...v });
  if (!r.ok) throw new Error(r.error);
  return r.spec as ForcesSpec;
};
const now = (v: object, change = {}): Result => {
  const s = read(v);
  return solve(s, { ...s.start, ...change });
};
const size = (r: Result, id: string) => r.forces.find((f) => f.id === id)?.size ?? 0;

describe("a block on a slope", () => {
  it("slides when it is smooth, at g sin of the angle", () => {
    const r = now({ setup: "slope", angle: 30, mass: 2 });
    expect(size(r, "weight")).toBeCloseTo(19.6);
    expect(size(r, "normal")).toBeCloseTo(19.6 * Math.cos(Math.PI / 6));
    expect(r.accel).toBeCloseTo(4.9);
    expect(r.net.angle).toBeCloseTo(210);
  });

  it("is held by just enough friction, until there isn't enough", () => {
    const held = now({ setup: "incline", angle: 20, mass: 2, mu: 0.5 });
    expect(held.net.size).toBe(0);
    expect(size(held, "friction")).toBeCloseTo(19.6 * Math.sin((20 * Math.PI) / 180));
    expect(size(held, "friction")).toBeLessThan(held.mostFriction!);
    const slips = now({ setup: "slope", angle: 30, mass: 2, mu: 0.5 });
    expect(slips.accel).toBeCloseTo(9.8 * (0.5 - 0.5 * Math.cos(Math.PI / 6)));
    // It gives way where tan(angle) = mu, whatever the mass.
    const edge = (Math.atan(0.5) * 180) / Math.PI;
    for (const mass of [1, 7]) {
      expect(now({ setup: "slope", angle: edge - 0.1, mass, mu: 0.5 }).net.size).toBe(0);
      expect(now({ setup: "slope", angle: edge + 0.1, mass, mu: 0.5 }).net.size).toBeGreaterThan(0);
    }
  });

  it("has friction point the other way when it is pushed uphill", () => {
    const up = now({ setup: "slope", angle: 30, mass: 2, mu: 0.2, push: 40 });
    expect(up.forces.find((f) => f.id === "friction")!.angle).toBeCloseTo(210);
    expect(up.net.angle).toBeCloseTo(30);
  });
});

describe("a box on the floor", () => {
  it("moves only when pushed harder than friction can hold", () => {
    const box = { setup: "flat", mass: 10, mu: 0.3 };
    const soft = now({ ...box, push: 20 });
    expect([soft.net.size, size(soft, "friction")]).toEqual([0, 20]);
    const hard = now({ ...box, push: 40 });
    expect(size(hard, "friction")).toBeCloseTo(29.4);
    expect(hard.accel).toBeCloseTo(1.06);
  });

  it("weighs less on the floor when pulled upwards, and can be lifted off", () => {
    const pulled = now({ setup: "floor", mass: 2, mu: 0.4, push: 10, pushAngle: 30 });
    expect(size(pulled, "normal")).toBeCloseTo(14.6);
    const off = now({ setup: "floor", mass: 2, mu: 0.4, push: 40, pushAngle: 90 });
    expect(off.lifted).toBe(true);
    expect([size(off, "normal"), size(off, "friction")]).toEqual([0, 0]);
    expect(off.accel).toBeCloseTo(10.2);
  });
});

describe("hanging, and forces given one by one", () => {
  it("shares a weight between two ropes so that they balance", () => {
    for (const ropes of [[30, 60], [45, 45], [20, 80], [90, 90], [90]]) {
      const r = now({ setup: "hanging", mass: 5, ropes });
      expect(r.net.size).toBe(0);
    }
    expect(size(now({ setup: "hanging", mass: 5, ropes: [30, 30] }), "tension")).toBeCloseTo(49);
  });

  it("adds up forces it is given", () => {
    const r = now({ forces: [{ name: "Thrust", size: 30, angle: 0 }, { name: "Drag", size: 10, angle: 180 }, { name: "Lift", size: 15, angle: 90 }], mass: 5 });
    expect(r.net.size).toBeCloseTo(25);
    expect(r.accel).toBeCloseTo(5);
    expect(now({ forces: [{ size: 5, angle: 0 }] }).accel).toBeNull();
  });

  it("says what is wrong", () => {
    expect(normalize({ type: "forces", setup: "flat", mass: -1 })).toMatchObject({ ok: false });
    expect(normalize({ type: "forces", setup: "flat", friction: 12 })).toMatchObject({ ok: false });
    expect(normalize({ type: "forces", forces: [{ name: "Push" }] })).toMatchObject({ ok: false });
  });
});

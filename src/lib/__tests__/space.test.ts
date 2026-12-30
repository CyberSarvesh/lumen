import { describe, expect, it } from "vitest";
import { cross, dot, floorArrow, heights, project, size, slopes, type SurfaceSpec, type V3 } from "../space";
import { normalize } from "../visual";

const read = (v: object): SurfaceSpec => {
  const r = normalize(v);
  if (!r.ok) throw new Error(r.error);
  expect(r.spec.type).toBe("surface");
  return r.spec as SurfaceSpec;
};

describe("turning", () => {
  it("keeps every length, whichever way it is turned", () => {
    const p: V3 = [1, 2, 3];
    for (const yaw of [0, 1, 4]) for (const pitch of [-1.5, 0, 0.7]) expect(Math.hypot(...Object.values(project(p, { yaw, pitch })))).toBeCloseTo(size(p), 9);
  });

  it("shows x across and z up from the side, and y up from above", () => {
    expect(project([1, 0, 0], { yaw: 0, pitch: 0 })).toMatchObject({ u: 1 });
    expect(project([0, 0, 1], { yaw: 0, pitch: 0 }).v).toBeCloseTo(1);
    expect(project([0, 1, 0], { yaw: 0, pitch: Math.PI / 2 }).v).toBeCloseTo(1);
    // From above, higher is nearer.
    expect(project([0, 0, 1], { yaw: 0, pitch: Math.PI / 2 }).near).toBeCloseTo(1);
  });

  it("makes a cross product at right angles to both, as long as their area", () => {
    const [a, b]: V3[] = [[1, 2, 0], [0, 1, 3]];
    const c = cross(a, b);
    expect([dot(a, c), dot(b, c)]).toEqual([0, 0]);
    expect(size(c) ** 2).toBeCloseTo(dot(a, a) * dot(b, b) - dot(a, b) ** 2);
    expect(cross([1, 0, 0], [0, 1, 0])).toEqual([0, 0, 1]);
  });
});

describe("3D graphs", () => {
  it("reads a surface however it is written", () => {
    for (const v of [
      { type: "surface", z: "x^2 - y^2" },
      { type: "3d", f: "f(x,y) = x^2 - y^2" },
      { type: "surface", functions: [{ expr: "z = x^2 - y^2" }] },
      { z: "x^2-y^2", x: [-2, 2] },
      // The mistake models make most: a formula in x and y given as a flat graph.
      { type: "function", functions: ["x^2 - y^2"] },
    ])
      expect(read(v).f!(3, 2, {})).toBe(5);
    expect(read({ type: "surface", z: "a*x*y", sliders: [{ name: "a", min: 0, max: 2, value: 1 }], y: [0, 4] })).toMatchObject({ y: [0, 4], x: [-2, 2] });
  });

  it("has the right slopes", () => {
    const s = read({ type: "surface", z: "x^2 + 3*x*y", point: [1, 9] });
    expect(s.point).toEqual([1, 2]);
    const [dx, dy] = slopes(s.f!, 1, 2, {});
    expect(dx).toBeCloseTo(8, 5);
    expect(dy).toBeCloseTo(3, 5);
  });

  it("points the gradient's arrow the way the slopes say, whatever the ranges", () => {
    const [x, y] = floorArrow([3, 4], 10);
    expect([x, y]).toEqual([6, 8]);
    expect(y / x).toBeCloseTo(4 / 3);
  });

  it("trims a pole, and leaves a bowl its rim", () => {
    const bowl = Array.from({ length: 100 }, (_, i) => (i / 50 - 1) ** 2);
    expect(heights(bowl)).toEqual([0, 1]);
    const pole = Array.from({ length: 1000 }, (_, i) => 1 / (i / 1000 + 1e-6));
    expect(heights(pole)[1]).toBeLessThan(100);
    expect(heights([NaN, 2, 2])).toEqual([1, 3]);
  });

  it("takes arrows and curves, and says what is missing", () => {
    expect(read({ type: "surface", vectors: [[1, 0, 0], { to: [0, 1, 0], label: "b" }], cross: true })).toMatchObject({ cross: true, f: null });
    expect(read({ type: "surface", curve: { x: "cos(t)", y: "sin(t)", z: "t/4" }, t: [0, 12] }).curve!.at(0, {})).toEqual([1, 0, 0]);
    expect(normalize({ type: "surface" })).toMatchObject({ ok: false });
    expect(normalize({ type: "surface", z: "x + q" })).toMatchObject({ ok: false });
    // A flat graph with an ordinary mistake still says so in its own words.
    expect(normalize({ type: "function", functions: ["x +"] })).toMatchObject({ ok: false, error: expect.stringContaining('Can\'t read "x +"') });
  });
});

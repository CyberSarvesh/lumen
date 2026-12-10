import { describe, expect, it } from "vitest";
import { angleDeg, dist, equalView, normalizeGeometry, normalizeParametric, polygonArea } from "../shapes";
import { normalize } from "../visual";

describe("parametric and polar curves", () => {
  it("draws a circle from cos and sin", () => {
    const s = normalizeParametric({ curves: [{ x: "cos t", y: "sin t" }] }, undefined, false);
    expect(s.curves[0].x(0)).toBeCloseTo(1);
    expect(s.curves[0].y(Math.PI / 2)).toBeCloseTo(1);
  });
  it("turns r(theta) into points; a cardioid reaches 2 on the right", () => {
    const s = normalizeParametric({ functions: ["1 + cos(theta)"] }, undefined, true);
    expect(s.curves[0].x(0)).toBeCloseTo(2);
    expect(s.curves[0].y(0)).toBeCloseTo(0);
    expect(s.curves[0].x(Math.PI)).toBeCloseTo(0);
  });
  it("lets sliders reshape a curve", () => {
    const s = normalizeParametric({ curves: [{ x: "a*cos t", y: "sin t" }], sliders: [{ name: "a", min: 1, max: 3, value: 2 }] }, undefined, false);
    expect(s.curves[0].x(0, { a: 3 })).toBeCloseTo(3);
  });
  it("explains what is missing", () => {
    expect(() => normalizeParametric({}, undefined, false)).toThrow(/curves/);
    expect(() => normalizeParametric({ curves: [{ x: "cos t" }] }, undefined, false)).toThrow(/both/);
    expect(() => normalizeParametric({ functions: [] }, undefined, true)).toThrow(/polar/);
  });
  it("is reachable from a visual block", () => {
    expect(normalize('{"type":"polar","functions":["2 sin(3 theta)"]}').ok).toBe(true);
    expect(normalize('{"type":"parametric","curves":[{"x":"t","y":"t^2"}]}').ok).toBe(true);
  });
});

describe("geometry", () => {
  const tri = { points: { A: [0, 0], B: [4, 0], C: [0, 3] }, shapes: [{ polygon: ["A", "B", "C"] }, { angle: ["B", "A", "C"] }, { circle: { center: "A", through: "B" } }] };
  it("reads points and shapes", () => {
    const g = normalizeGeometry(tri);
    expect(g.shapes.map((s) => s.kind)).toEqual(["polygon", "angle", "circle"]);
    expect(g.points.C).toEqual([0, 3]);
  });
  it("measures a 3-4-5 triangle", () => {
    expect(dist([0, 0], [4, 0])).toBe(4);
    expect(dist([4, 0], [0, 3])).toBe(5);
    expect(polygonArea([[0, 0], [4, 0], [0, 3]])).toBe(6);
    expect(angleDeg([4, 0], [0, 0], [0, 3])).toBeCloseTo(90);
    expect(angleDeg([0, 0], [4, 0], [0, 3])).toBeCloseTo(36.87, 1);
  });
  it("makes points draggable on request", () => {
    expect(normalizeGeometry({ ...tri, draggable: ["C", "Z"] }).draggable).toEqual(["C"]);
    expect(normalizeGeometry({ ...tri, draggable: true }).draggable).toEqual(["A", "B", "C"]);
  });
  it("catches mistakes", () => {
    expect(() => normalizeGeometry({})).toThrow(/points/);
    expect(() => normalizeGeometry({ points: { A: [0, 0] }, shapes: [{ segment: ["A", "Q"] }] })).toThrow(/"Q"/);
    expect(() => normalizeGeometry({ points: { A: [0, 0], B: [1, 1] }, shapes: [{ polygon: ["A", "B"] }] })).toThrow(/three/);
    expect(() => normalizeGeometry({ points: { A: [0, 0] }, shapes: [{ circle: { center: "A" } }] })).toThrow(/radius/);
    expect(() => normalizeGeometry({ points: { A: [0, 0] }, shapes: [{ blob: 1 }] })).toThrow(/Each shape/);
  });
  it("is reachable from a visual block", () => {
    expect(normalize(JSON.stringify({ type: "geometry", ...tri })).ok).toBe(true);
  });
});

describe("equalView", () => {
  it("keeps x and y at the same scale", () => {
    const v = equalView({ x0: 0, x1: 4, y0: 0, y1: 3 }, 2);
    expect((v.x[1] - v.x[0]) / (v.y[1] - v.y[0])).toBeCloseTo(2);
  });
});

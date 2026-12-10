import { describe, expect, it } from "vitest";
import { fieldAt, normalizeField, seeds, trace } from "../field";
import { normalize } from "../visual";

describe("fields", () => {
  it("a spinning field makes circles", () => {
    const s = normalizeField({ fx: "-y", fy: "x" });
    const pts = trace(s, {}, 2, 0, 1, 380);
    expect(pts.length).toBeGreaterThan(100);
    for (const [x, y] of pts) expect(Math.abs(Math.hypot(x, y) - 2)).toBeLessThan(0.02);
  });

  it("follows a slope field to the true solution (y' = y gives e^x)", () => {
    const s = normalizeField({ dy: "y", x: [0, 3], y: [0, 25] });
    const pts = trace(s, {}, 0, 1, 1, 3000);
    const hit = pts.find((p) => p[0] >= 1)!;
    expect(hit[1]).toBeCloseTo(Math.E, 1);
  });

  it("slope marks always point to the right", () => {
    const s = normalizeField({ dy: "-5*x" });
    for (const x of [-3, 0, 4]) expect(fieldAt(s, {}, x, 1)[0]).toBeGreaterThan(0);
  });

  it("two opposite charges: the field between them points from + to -", () => {
    const s = normalizeField({ charges: [{ x: -1, y: 0, q: 1 }, { x: 1, y: 0, q: -1 }] });
    const [ex, ey] = fieldAt(s, {}, 0, 0);
    expect(ex).toBeGreaterThan(0);
    expect(Math.abs(ey)).toBeLessThan(1e-9);
  });

  it("lines of force leave the + charge and end on the -", () => {
    const s = normalizeField({ charges: [{ x: -2, y: 0, q: 1 }, { x: 2, y: 0, q: -1 }], x: [-6, 6], y: [-4, 4] });
    const line = trace(s, {}, -1.9, 0, 1, 800);
    const end = line[line.length - 1];
    expect(Math.hypot(end[0] - 2, end[1])).toBeLessThan(0.4);
    expect(seeds(s).length).toBeGreaterThanOrEqual(8);
  });

  it("sliders reshape the field", () => {
    const s = normalizeField({ fx: "a*y", fy: "0", sliders: [{ name: "a", min: 0, max: 3, value: 1 }] });
    expect(fieldAt(s, { a: 3 }, 0, 2)[0]).toBe(6);
  });

  it("reads mistakes plainly", () => {
    expect(() => normalizeField({})).toThrow(/fx/);
    expect(() => normalizeField({ fx: "foo(", fy: "x" })).toThrow(/Can't read/);
    expect(() => normalizeField({ fx: "x", fy: "y", sliders: [{ name: "y" }] })).toThrow(/position/);
    expect(normalize('{"type":"field","dy":"x-y"}').ok).toBe(true);
  });
});

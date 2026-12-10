import { describe, expect, it } from "vitest";
import { Grid, normalizeGrid } from "../grid";

const make = (raw: Record<string, unknown>) => new Grid(normalizeGrid(raw));
const total = (g: Grid) => g.a.reduce((s, v) => s + v, 0);

describe("grid worlds", () => {
  it("a Life glider moves one cell down and right every 4 steps", () => {
    const g = make({ rule: "life", init: "glider", size: [20, 20] });
    const before = Array.from(g.a).map((v, i) => (v ? [i % 20, Math.floor(i / 20)] : null)).filter(Boolean) as number[][];
    for (let i = 0; i < 4; i++) g.step();
    const after = Array.from(g.a).map((v, i) => (v ? [i % 20, Math.floor(i / 20)] : null)).filter(Boolean) as number[][];
    expect(after.length).toBe(5);
    const key = (p: number[]) => `${p[0]},${p[1]}`;
    expect(new Set(after.map(key))).toEqual(new Set(before.map((p) => key([p[0] + 1, p[1] + 1]))));
  });

  it("heat spreads out but the total stays the same with no cooling", () => {
    const g = make({ rule: "heat", size: [30, 20], sliders: [{ name: "cooling", value: 0 }] });
    const t0 = total(g);
    const peak0 = Math.max(...g.a);
    for (let i = 0; i < 100; i++) g.step();
    expect(total(g)).toBeCloseTo(t0, 2);
    expect(Math.max(...g.a)).toBeLessThan(peak0 * 0.7);
  });

  it("heat dies away with cooling", () => {
    const g = make({ rule: "heat", size: [20, 20], sliders: [{ name: "cooling", min: 0, max: 0.05, value: 0.05 }] });
    const t0 = total(g);
    for (let i = 0; i < 100; i++) g.step();
    expect(total(g)).toBeLessThan(t0 * 0.1);
  });

  it("a ripple spreads outward from the poke", () => {
    const g = make({ rule: "wave", size: [41, 41] });
    const cx = 20;
    expect(Math.abs(g.a[20 * 41 + cx + 12])).toBeLessThan(1e-3);
    for (let i = 0; i < 25; i++) g.step();
    let far = 0;
    for (let c = cx + 8; c < 41; c++) far = Math.max(far, Math.abs(g.a[20 * 41 + c]));
    expect(far).toBeGreaterThan(0.01);
    expect(Number.isFinite(total(g))).toBe(true);
  });

  it("a wave stays stable for a long time", () => {
    const g = make({ rule: "wave", size: [30, 30], sliders: [{ name: "speed", value: 0.5 }, { name: "damping", value: 0 }] });
    for (let i = 0; i < 500; i++) g.step();
    expect(Math.max(...g.a.map(Math.abs))).toBeLessThan(5);
  });

  it("a fire burns trees away", () => {
    const g = make({ rule: "fire", size: [40, 30], density: 0.9, sliders: [{ name: "grow", value: 0 }, { name: "lightning", value: 0 }] });
    const t0 = g.counts().trees;
    for (let i = 0; i < 80; i++) g.step();
    expect(g.counts().trees).toBeLessThan(t0 * 0.3);
    expect(g.counts().burning).toBe(0);
  });

  it("an epidemic spreads and then everyone recovers", () => {
    const g = make({ rule: "epidemic", size: [40, 30], density: 0.95, sliders: [{ name: "infect", value: 0.6 }, { name: "recover", value: 0.2 }] });
    for (let i = 0; i < 300; i++) g.step();
    const c = g.counts();
    expect(c.sick).toBe(0);
    expect(c.recovered).toBeGreaterThan(50);
  });

  it("without any spread chance, only the first person is ever sick", () => {
    const g = make({ rule: "epidemic", size: [20, 20], sliders: [{ name: "infect", value: 0 }, { name: "recover", value: 0.2 }] });
    for (let i = 0; i < 100; i++) g.step();
    expect(g.counts().recovered).toBe(1);
  });

  it("reads mistakes plainly", () => {
    expect(() => normalizeGrid({})).toThrow(/rule/);
    expect(() => normalizeGrid({ rule: "heat", sliders: [{ name: "bounce" }] })).toThrow(/diffusion/);
    expect(normalizeGrid({ rule: "heat", size: [999, 999] }).cols).toBe(120);
  });
});

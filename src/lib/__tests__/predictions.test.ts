import { describe, expect, it } from "vitest";
import { registeredComponents } from "@components/index";
import { flight } from "@components/projectile_lab/model";
import { equilibriumMix } from "@components/reaction_kinetics/model";
import { partsIn } from "@components/cell_explorer/model";
import { dotsFor, learn, newNet, wrong } from "@components/tiny_network/model";
import { PREDICTIONS, predictionsFor } from "../predictions";

const answer = (id: string) => PREDICTIONS.find((p) => p.id === id)!.answer;

describe("predictions", () => {
  it("has some for every instrument, and only uses what each can do", () => {
    for (const { manifest } of registeredComponents) {
      const mine = predictionsFor(manifest.id);
      expect(mine.length).toBeGreaterThanOrEqual(3);
      for (const s of mine.flatMap((p) => [...p.setup, ...p.reveal])) {
        expect(s.on).toBe(manifest.id);
        expect(Object.keys(manifest.actions)).toContain(s.action);
        for (const a of Object.keys(s.args ?? {})) expect(Object.keys(manifest.actions[s.action].args)).toContain(a);
      }
      // Never always the same place.
      expect(new Set(mine.map((p) => p.options.indexOf(p.answer))).size).toBeGreaterThan(1);
    }
    expect(new Set(PREDICTIONS.map((p) => p.id)).size).toBe(PREDICTIONS.length);
    for (const p of PREDICTIONS) expect(p.options).toContain(p.answer);
  });

  // The answers, worked out from the same rules the instruments run on.
  it("is right about the throws", () => {
    const go = (speed: number, angle: number, g = 9.81) => flight({ speed, angle, height: 0, g }).range;
    expect(go(20, 60)).toBeCloseTo(go(20, 30));
    expect(answer("thirty-and-sixty")).toMatch(/same/);
    expect(go(20, 45) / go(10, 45)).toBeCloseTo(4);
    expect(go(10, 45, 1.62) / go(10, 45)).toBeCloseTo(6.06, 1);
  });

  it("is right about the flask", () => {
    const b = (T: number, catalyst = false, reversible = true) => equilibriumMix({ a: 1, b: 0 }, { T, catalyst, reversible }).b;
    expect(b(380)).toBeLessThan(b(320));
    expect(b(320) - b(380)).toBeLessThan(0.1);
    expect(b(320, true)).toBeCloseTo(b(320));
    expect(b(320, false, false)).toBe(1);
  });

  it("is right about the curves", () => {
    const at = (f: (x: number) => number, x: number) => (f(x + 1e-5) - f(x - 1e-5)) / 2e-5;
    expect(at(Math.sin, 1.5708)).toBeCloseTo(0, 3);
    expect(at((x) => x ** 3 - 2 * x, 0)).toBeCloseTo(-2, 3);
    expect(at((x) => x * x, 2)).toBeCloseTo(4, 3);
  });

  it("is right about the ball", () => {
    // The instrument's own two-valley curve.
    const loss = (x: number) => 0.18 * x ** 4 - 1.1 * x * x + 0.35 * x + 2.5;
    let x = 2.5;
    for (let i = 0; i < 12; i++) x -= 0.1 * (0.72 * x ** 3 - 2.2 * x + 0.35);
    expect(x).toBeGreaterThan(1.4);
    expect(loss(-1.82)).toBeLessThan(loss(x));
    expect(2.5 - 0.5 * 2 * 2.5).toBe(0);
  });

  it("is right about the cell", () => {
    expect(partsIn("plant").filter((p) => p.cells.length === 1)).toHaveLength(3);
  });

  it("is right about the network", () => {
    const go = (layout: "ring" | "corners" | "messy", neurons: number, passes: number) => wrong(learn(newNet(neurons), dotsFor(layout).seen, passes), dotsFor(layout).unseen);
    expect(go("ring", 0, 400)).toBeGreaterThan(0.25);
    expect(go("corners", 8, 400)).toBeLessThan(0.05);
    expect(Math.round(go("messy", 8, 20) * 100)).toBe(19);
    expect(go("messy", 8, 420)).toBeGreaterThan(0.27);
  });
});

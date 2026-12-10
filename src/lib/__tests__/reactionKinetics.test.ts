import { describe, expect, it } from "vitest";
import {
  advance,
  atEquilibrium,
  equilibriumConstant,
  equilibriumMix,
  halfLife,
  rateConstants,
  rates,
  type Conditions,
  type Mix,
} from "../../../components/reaction_kinetics/model";

const room: Conditions = { T: 300, catalyst: false, reversible: true };
const run = (m: Mix, c: Conditions, seconds: number) => {
  for (let t = 0; t < seconds; t += 0.02) m = advance(m, c, 0.02);
  return m;
};

describe("reaction kinetics model", () => {
  it("starts at the calibrated rate and conserves material", () => {
    expect(rateConstants(room).kf).toBeCloseTo(0.05, 6);
    const m = run({ a: 1, b: 0 }, room, 20);
    expect(m.a + m.b).toBeCloseTo(1, 9);
    expect(m.a).toBeLessThan(1);
  });

  it("settles where forward and reverse rates match, at [B]/[A] = K", () => {
    const m = run({ a: 1, b: 0 }, room, 400);
    expect(atEquilibrium(m, room)).toBe(true);
    const r = rates(m, room);
    expect(r.forward).toBeCloseTo(r.reverse, 6);
    expect(m.b / m.a).toBeCloseTo(equilibriumConstant(room), 3);
    expect(m.a).toBeCloseTo(equilibriumMix({ a: 1, b: 0 }, room).a, 4);
  });

  it("heat speeds it up but, being exothermic, leaves less B at balance", () => {
    const hot = { ...room, T: 360 };
    expect(rateConstants(hot).kf).toBeGreaterThan(rateConstants(room).kf * 3);
    expect(equilibriumConstant(hot)).toBeLessThan(equilibriumConstant(room));
  });

  it("a catalyst speeds both ways equally: faster, same balance", () => {
    const cat = { ...room, catalyst: true };
    expect(halfLife(cat)).toBeLessThan(halfLife(room) / 5);
    expect(equilibriumConstant(cat)).toBeCloseTo(equilibriumConstant(room), 9);
  });

  it("adding A pushes more B to form (Le Chatelier); one-way runs to completion", () => {
    const settled = run({ a: 1, b: 0 }, room, 400);
    const after = run({ a: settled.a + 0.5, b: settled.b }, room, 400);
    expect(after.b).toBeGreaterThan(settled.b);
    expect(after.b / after.a).toBeCloseTo(equilibriumConstant(room), 3);
    const oneWay = { ...room, reversible: false };
    expect(run({ a: 1, b: 0 }, oneWay, 400).a).toBeLessThan(1e-6);
    expect(equilibriumConstant(oneWay)).toBe(Infinity);
  });
});

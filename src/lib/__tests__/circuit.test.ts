import { describe, expect, it } from "vitest";
import { Circuit, normalizeCircuit } from "../circuit";

const make = (raw: Record<string, unknown>) => new Circuit(normalizeCircuit(raw));

const divider = {
  parts: [
    { kind: "battery", id: "B", a: "top", b: "gnd", v: 9 },
    { kind: "resistor", id: "R1", a: "top", b: "mid", r: 100 },
    { kind: "resistor", id: "R2", a: "mid", b: "gnd", r: 200 },
  ],
};

describe("circuits", () => {
  it("a voltage divider gives two thirds of the battery across the lower resistor", () => {
    const c = make(divider);
    const s = c.solve();
    expect(s.volts.mid).toBeCloseTo(6, 6);
    expect(s.parts.R1.i).toBeCloseTo(0.03, 6);
    expect(s.parts.R2.v).toBeCloseTo(6, 6);
    expect(s.parts.B.i).toBeCloseTo(0.03, 6); // supplying, so positive
  });

  it("power in equals power out", () => {
    const s = make(divider).solve();
    expect(-s.parts.B.p).toBeCloseTo(s.parts.R1.p + s.parts.R2.p, 8);
    expect(s.parts.B.p).toBeLessThan(0);
  });

  it("two equal resistors in parallel double the current", () => {
    const s = make({
      parts: [
        { kind: "battery", id: "B", a: "t", b: "g", v: 10 },
        { kind: "resistor", id: "R1", a: "t", b: "g", r: 100 },
        { kind: "resistor", id: "R2", a: "t", b: "g", r: 100 },
      ],
    }).solve();
    expect(s.parts.B.i).toBeCloseTo(0.2, 8);
  });

  it("an open switch stops the current and a closed one lets it flow", () => {
    const c = make({
      parts: [
        { kind: "battery", a: "t", b: "g", v: 12 },
        { kind: "switch", id: "S", a: "t", b: "m", closed: false },
        { kind: "bulb", id: "L", a: "m", b: "g", r: 24 },
      ],
    });
    expect(Math.abs(c.solve().parts.L.i)).toBeLessThan(1e-9);
    expect(c.solve().parts.L.glow).toBeLessThan(1e-9);
    c.closed.S = true;
    const s = c.solve();
    expect(s.parts.L.i).toBeCloseTo(0.5, 3);
    expect(s.parts.L.p).toBeCloseTo(6, 2);
    expect(s.parts.L.glow).toBeCloseTo(1, 2);
  });

  it("flipping the battery flips the current", () => {
    const s = make({ parts: [{ kind: "battery", id: "B", a: "g", b: "t", v: 5 }, { kind: "resistor", id: "R", a: "t", b: "g", r: 50 }], ground: "g" }).solve();
    expect(s.parts.R.i).toBeCloseTo(-0.1, 8); // flows g -> t, against a -> b
    expect(s.parts.B.i).toBeCloseTo(0.1, 8); // the battery is still supplying
    expect(s.volts.t).toBeCloseTo(-5, 8);
  });

  it("a capacitor charges the way e^(-t/RC) says", () => {
    const c = make({
      dt: 0.001,
      parts: [
        { kind: "battery", a: "t", b: "g", v: 5 },
        { kind: "resistor", id: "R", a: "t", b: "c", r: 1000 },
        { kind: "capacitor", id: "C", a: "c", b: "g", c: 0.001 },
      ],
    });
    for (let i = 0; i < 1000; i++) c.step();
    expect(c.capV.C).toBeGreaterThan(5 * (1 - Math.exp(-1)) * 0.99);
    expect(c.capV.C).toBeLessThan(5 * (1 - Math.exp(-1)) * 1.01);
    for (let i = 0; i < 6000; i++) c.step();
    expect(c.capV.C).toBeGreaterThan(4.98);
    expect(Math.abs(c.solve().parts.R.i)).toBeLessThan(1e-4);
  });

  it("sliders and expressions set the values", () => {
    const c = make({ params: [{ name: "R", min: 10, max: 500, value: 50 }], parts: [{ kind: "battery", a: "t", b: "g", v: 10 }, { kind: "resistor", id: "R1", a: "t", b: "g", r: "R*2" }] });
    expect(c.solve().parts.R1.i).toBeCloseTo(0.1, 8);
    c.params.R = 250;
    expect(c.solve().parts.R1.i).toBeCloseTo(0.02, 8);
  });

  it("a wire closes a loop and has no voltage across it", () => {
    const s = make({
      parts: [
        { kind: "battery", id: "B", a: "t", b: "g", v: 6 },
        { kind: "resistor", id: "R", a: "t", b: "m", r: 60 },
        { kind: "wire", a: "m", b: "g" },
      ],
    }).solve();
    expect(s.parts.R.i).toBeCloseTo(0.1, 3);
    expect(Math.abs(s.parts.W1.v)).toBeLessThan(1e-3);
  });

  it("reads mistakes plainly", () => {
    expect(() => normalizeCircuit({})).toThrow(/parts/);
    expect(() => normalizeCircuit({ parts: [{ kind: "flux", a: "x", b: "y" }] })).toThrow(/Unknown part/);
    expect(() => normalizeCircuit({ parts: [{ kind: "resistor", a: "x", b: "x", r: 5 }] })).toThrow(/both ends/);
    expect(() => normalizeCircuit({ parts: [{ kind: "resistor", a: "x", b: "y" }] })).toThrow(/needs a value/);
    expect(() => normalizeCircuit({ parts: [{ kind: "resistor", a: "x", b: "y", r: 5 }], ground: "q" })).toThrow(/ground/);
    expect(() => make({ parts: [{ kind: "battery", a: "t", b: "g", v: 5 }, { kind: "resistor", a: "t", b: "g", r: 0 }] }).solve()).toThrow(/above 0/);
    expect(() => make({ parts: [{ kind: "battery", id: "B1", a: "t", b: "g", v: 5 }, { kind: "battery", id: "B2", a: "t", b: "g", v: 9 }] }).solve()).toThrow(/can't be solved/);
  });
});

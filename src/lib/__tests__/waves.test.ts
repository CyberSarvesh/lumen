import { describe, expect, it } from "vitest";
import { act, CORK, height, start, swing, WIDE, type State } from "@components/wave_lab/model";

const does = (s: State, action: string, args = {}) => act(s, action, args, false);
const two = (args = {}) => does(start(), "second_wave", { on: true, size: 0.3, shift: 0, ...args });
const places = Array.from({ length: 60 }, (_, i) => (i / 60) * WIDE);

describe("waves", () => {
  it("moves to the right without changing shape", () => {
    const s = start();
    for (const x of places) expect(height(s, x + 0.7, 0.7)).toBeCloseTo(height(s, x, 0), 9);
  });

  it("builds up in step, and cancels half a wave behind", () => {
    expect(swing(two())).toBeCloseTo(2 * swing(start()), 3);
    for (const x of places) for (const t of [0, 0.4, 1.3]) expect(height(two({ shift: 180 }), x, t)).toBeCloseTo(0, 9);
  });

  it("stands still head on: the cork stops, and beside it the water moves twice as far", () => {
    const s = two({ opposite: true });
    expect(swing(s)).toBeCloseTo(0, 9);
    expect(swing(s, CORK + s.length / 4)).toBeCloseTo(0.6, 3);
  });

  it("keeps to its limits and ignores what it can't use", () => {
    expect(does(start(), "set_wave", { size: 9, length: 0 })).toMatchObject({ size: 0.5, length: 1 });
    expect(does(start(), "set_wave", { size: "big" })).toMatchObject({ size: 0.3, length: 2 });
    expect(does(start(), "fly")).toEqual(start());
  });
});

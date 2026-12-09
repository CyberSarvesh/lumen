import { describe, expect, it } from "vitest";
import { covers, explainDelta, keyPoints, scoreExplanation } from "../explain";

// The same cases as the Rust tests in agent/assessor.rs: the two must agree.
const NOTE =
  "Walk downhill on the [[Loss Function]] by stepping against the [[Gradient Vector|gradient]].\n\n- The **learning rate** sets the step size.\n\n## Why it can get stuck\n\nAt a [[Local Minima & Saddle Points|local minimum]] the gradient is zero.";

describe("explain it back", () => {
  it("takes key points from links, bold and headings", () => {
    expect(keyPoints(NOTE)).toEqual([
      "Loss Function",
      "Gradient Vector",
      "learning rate",
      "Why it can get stuck",
      "Local Minima & Saddle Points",
    ]);
  });

  it("matches other word forms by stem", () => {
    expect(covers("you go down the loss functions", "Loss Function")).toBe(true);
    expect(covers("it can stop at a local minimum or a saddle point", "Local Minima & Saddle Points")).toBe(true);
    expect(covers("slope", "Loss Function")).toBe(false);
  });

  it("scores a good explanation high and caps a short one", () => {
    const good =
      "You start somewhere on the loss function and keep stepping against the gradient vector. The learning rate decides how big each step is. It can get stuck at a local minimum or a saddle point, where the gradient is zero.";
    const r = scoreExplanation(NOTE, good);
    expect(r.score).toBeGreaterThanOrEqual(0.75);
    expect(r.tooShort).toBe(false);
    const s = scoreExplanation(NOTE, "loss function gradient vector learning rate");
    expect(s.tooShort).toBe(true);
    expect(s.score).toBeLessThanOrEqual(0.3);
  });

  it("rewards gently", () => {
    expect(explainDelta(0.9)).toBeGreaterThan(explainDelta(0.6));
    expect(explainDelta(0.3)).toBe(0);
    expect(explainDelta(0.1)).toBeLessThan(0);
  });
});

import { describe, expect, it } from "vitest";
import { dialStretch } from "../light";

describe("dialStretch", () => {
  it("widens the dial on a wide window, up to a limit", () => {
    expect(dialStretch(1000, 800)).toBeCloseTo(1.25);
    expect(dialStretch(1600, 700)).toBe(1.35);
  });

  it("never squashes it, and copes with no room", () => {
    expect(dialStretch(500, 800)).toBe(1);
    expect(dialStretch(1000, 0)).toBe(1);
    expect(dialStretch(1000, -50)).toBe(1);
  });
});

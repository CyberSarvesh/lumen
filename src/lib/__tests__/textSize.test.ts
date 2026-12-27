import { describe, expect, it } from "vitest";
import { readSize, stepSize } from "../textSize";

describe("text size", () => {
  it("steps up and down and stops at the ends", () => {
    expect([stepSize(1, 1), stepSize(1, -1), stepSize(1.3, 1), stepSize(0.9, -1)]).toEqual([1.15, 0.9, 1.3, 0.9]);
  });
  it("falls back to normal for anything it didn't save", () => {
    expect([readSize("1.15"), readSize(null), readSize("9"), readSize("big")]).toEqual([1.15, 1, 1, 1]);
  });
});

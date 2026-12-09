import { describe, expect, it } from "vitest";
import { hideIds, speakable } from "../text";
import { mathParts } from "../light";

describe("speakable", () => {
  it("reads a maths option as words", () => {
    expect(speakable("$f'(3)=6$ and $f(3)=9$")).toBe("f prime of 3 equals 6 and f of 3 equals 9");
  });
  it("handles powers, fractions and Greek letters", () => {
    expect(speakable("$x^2$")).toBe("x squared");
    expect(speakable("$\\frac{2}{L}$")).toBe("2 over L");
    expect(speakable("$\\eta$")).toBe("eta");
  });
  it("leaves plain text alone", () => {
    expect(speakable("I'm not sure yet")).toBe("I'm not sure yet");
  });
});

describe("hideIds", () => {
  it("drops bracketed internal ids", () => {
    expect(hideIds("**Derivative (`misc-deriv-value`)**: confused")).toBe("**Derivative**: confused");
  });
  it("turns a lone misc id into words", () => {
    expect(hideIds("see `misc-lr-bigger`")).toBe("see lr bigger");
  });
  it("keeps ordinary code spans", () => {
    expect(hideIds("call `vault_read` first")).toBe("call `vault_read` first");
  });
});

describe("mathParts", () => {
  it("splits x0 into a subscript", () => {
    expect(mathParts("f(x0) at x_1")).toEqual([
      { text: "f(" },
      { text: "x", sub: "0" },
      { text: ") at " },
      { text: "x", sub: "1" },
    ]);
  });
  it("leaves words with digits alone", () => {
    expect(mathParts("mp3 and x10")).toEqual([{ text: "mp3 and x10" }]);
  });
});

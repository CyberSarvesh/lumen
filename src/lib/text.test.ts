import { describe, expect, it } from "vitest";
import { withMath } from "./text";

describe("withMath", () => {
  it("wraps a bare formula so it renders instead of showing raw LaTeX", () => {
    expect(withMath("\\frac{dx}{dt} = \\frac{dx}{dT} \\cdot \\frac{dT}{dt}")).toBe(
      "$\\frac{dx}{dt} = \\frac{dx}{dT} \\cdot \\frac{dT}{dt}$",
    );
  });

  it("leaves text that already has math delimiters alone", () => {
    expect(withMath("The rate is $\\frac{a}{b}$")).toBe("The rate is $\\frac{a}{b}$");
  });

  it("leaves plain text and sentences alone", () => {
    expect(withMath("It steps downhill")).toBe("It steps downhill");
    expect(withMath("Use the rule \\frac{a}{b} when two things change")).toBe(
      "Use the rule \\frac{a}{b} when two things change",
    );
  });
});

import { describe, expect, it } from "vitest";
import { prettyExpr } from "../visual";

describe("prettyExpr", () => {
  it("writes a formula the way it reads", () => {
    expect(prettyExpr("x^2")).toBe("x²");
    expect(prettyExpr("2*x - 1")).toBe("2x − 1");
    expect(prettyExpr("3*x**2 + x^(-1)")).toBe("3x² + x⁻¹");
    expect(prettyExpr("sin(x)*cos(x)")).toBe("sin(x)·cos(x)");
    expect(prettyExpr("sqrt(x) + pi")).toBe("√(x) + π");
  });
});

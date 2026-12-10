import { describe, expect, it } from "vitest";
import { parseExpr, parseExprWith, tryParseExpr } from "../expr";

const at = (src: string, x: number, v = "x") => parseExpr(src, v)(x);

describe("safe expression parser", () => {
  it("follows the usual precedence, with powers right-associative", () => {
    expect(at("1 + 2*3", 0)).toBe(7);
    expect(at("2^3^2", 0)).toBe(512);
    expect(at("-x^2", 3)).toBe(-9);
    expect(at("(1+2)*3", 0)).toBe(9);
    expect(at("x**2 - 2*x", 3)).toBe(3);
  });

  it("reads implicit multiplication the way people write it", () => {
    expect(at("2x", 3)).toBe(6);
    expect(at("3(x+1)", 1)).toBe(6);
    expect(at("2x^2", 3)).toBe(18);
    expect(at("x sin(x)", Math.PI / 2)).toBeCloseTo(Math.PI / 2);
    expect(at("2pi x", 1)).toBeCloseTo(2 * Math.PI);
    expect(at("sin 2x", Math.PI / 4)).toBeCloseTo(1);
    expect(at("sin x cos x", Math.PI / 4)).toBeCloseTo(0.5);
  });

  it("knows functions and constants, and other variables", () => {
    expect(at("sqrt(16) + abs(-2) + ln(e)", 0)).toBeCloseTo(7);
    expect(at("log(1000)", 0)).toBeCloseTo(3);
    expect(at("sigmoid(0)", 0)).toBe(0.5);
    expect(at("relu(x)", -2)).toBe(0);
    expect(at("exp(-k t)".replace("k", "0.5"), 2, "t")).toBeCloseTo(Math.exp(-1));
  });

  it("refuses anything that isn't maths", () => {
    expect(tryParseExpr("alert(1)")).toBeNull();
    expect(tryParseExpr("constructor")).toBeNull();
    expect(tryParseExpr("x; 1")).toBeNull();
    expect(tryParseExpr("x +")).toBeNull();
    expect(tryParseExpr("(x")).toBeNull();
    expect(() => parseExpr("foo(x)")).toThrow(/Unknown name/);
  });
});

describe("parameters", () => {
  it("reads named parameters from the environment at each call", () => {
    const f = parseExprWith("a sin(b x) + c", "x", ["a", "b", "c"]);
    expect(f(Math.PI / 2, { a: 2, b: 1, c: 1 })).toBeCloseTo(3);
    expect(f(Math.PI / 2, { a: 0, b: 1, c: 5 })).toBeCloseTo(5);
    expect(() => parseExprWith("x", "x", ["sin"])).toThrow();
  });
});

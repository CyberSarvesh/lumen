import { describe, expect, it } from "vitest";
import { rewriteLinks } from "../vault";

describe("rewriteLinks", () => {
  it("follows a rename in plain links, aliases and headings, but not in code", () => {
    const body = "The [[slope]] and [[Slope|it]] and [[Slope#Sign]].\n`[[Slope]]` stays.\n```\n[[Slope]]\n```\n[[Slopes]] too.\n";
    const { text, count } = rewriteLinks(body, "Slope", "Gradient");
    expect(count).toBe(3);
    expect(text).toBe("The [[Gradient]] and [[Gradient|it]] and [[Gradient#Sign]].\n`[[Slope]]` stays.\n```\n[[Slope]]\n```\n[[Slopes]] too.\n");
  });
  it("leaves a note with no such link exactly as it was", () => {
    const body = "Nothing about [[Derivative]] here.\r\n";
    expect(rewriteLinks(body, "Slope", "Gradient")).toEqual({ text: body, count: 0 });
  });
});

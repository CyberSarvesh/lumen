import { describe, expect, it } from "vitest";
import { reportUrl } from "../report";

const body = (url: string) => new URL(url).searchParams.get("body")!;

describe("reportUrl", () => {
  it("fills the new issue with the reply", () => {
    const url = reportUrl('  A "catalyst" & a 100% shift.\nSecond line  ');
    expect(url.startsWith("https://github.com/CyberSarvesh/lumen/issues/new?")).toBe(true);
    expect(body(url)).toContain('A "catalyst" & a 100% shift.\nSecond line');
    expect(body(url)).toContain("public");
    // The desktop opener refuses spaces and quotes.
    expect(url).not.toMatch(/[\s"]/);
  });

  it("cuts a long reply short enough for Windows to open, without splitting a character", () => {
    for (const reply of ["word ".repeat(4000), "𝑥²→".repeat(2000)]) {
      const url = reportUrl(reply);
      expect(url.length).toBeLessThanOrEqual(1900);
      expect(url.length).toBeGreaterThan(1700);
      expect(body(url).endsWith(" …")).toBe(true);
      expect(body(url)).not.toContain("\uFFFD");
    }
  });
});

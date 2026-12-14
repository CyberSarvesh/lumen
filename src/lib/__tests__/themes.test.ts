import { describe, expect, it } from "vitest";
import { contrast, modeOf, startingId, tame, THEMES, tokens } from "../themes";

const readable = (t: Record<string, string>) => {
  expect(contrast(t["--text"], t["--bg"])).toBeGreaterThanOrEqual(7);
  expect(contrast(t["--text-soft"], t["--surface-raised"])).toBeGreaterThanOrEqual(4.5);
  expect(contrast(t["--text-faint"], t["--surface-raised"])).toBeGreaterThanOrEqual(4.5);
  expect(contrast(t["--accent"], t["--bg"])).toBeGreaterThanOrEqual(4.5);
  expect(contrast(t["--accent-ink"], t["--accent"])).toBeGreaterThanOrEqual(4.5);
};

function hue(c: string) {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
  const d = Math.max(r, g, b) - Math.min(r, g, b);
  if (!d) return 0;
  const h = Math.max(r, g, b) === r ? (g - b) / d : Math.max(r, g, b) === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return (h * 60 + 360) % 360;
}
const hueGap = (a: string, b: string) => Math.min(Math.abs(hue(a) - hue(b)), 360 - Math.abs(hue(a) - hue(b)));
const distance = (a: string, b: string) =>
  Math.hypot(...[1, 3, 5].map((i) => parseInt(a.slice(i, i + 2), 16) - parseInt(b.slice(i, i + 2), 16)));

describe("themes", () => {
  const generated = THEMES.filter((t) => !t.builtin);

  it.each(generated.map((t) => [t.name, t] as const))("%s is readable", (_, theme) => {
    readable(tokens(theme));
  });

  it("keeps every accent clear of the misconception violet", () => {
    for (const t of THEMES) expect(hueGap(t.accent, "#7a66e0"), t.name).toBeGreaterThan(25);
  });

  // The background is most of the screen: two themes must not share one, whatever their accents.
  it("has no two that look alike", () => {
    for (const [i, a] of THEMES.entries())
      for (const b of THEMES.slice(i + 1)) expect(distance(a.base, b.base), `${a.name} / ${b.name}`).toBeGreaterThan(12);
  });

  it.each([
    ["all white", { base: "#ffffff", panel: "#ffffff", accent: "#ffffff" }],
    ["all black", { base: "#000000", panel: "#000000", accent: "#000000" }],
    ["clashing", { base: "#ff0000", panel: "#00ff00", accent: "#0000ff" }],
    ["mid grey", { base: "#808080", panel: "#808080", accent: "#808080" }],
  ])("keeps %s usable", (_, trio) => {
    readable(tokens(trio));
  });

  it("takes light or dark from the background of your own colours", () => {
    expect(modeOf({ base: "#fff8f0", panel: "#ffffff", accent: "#225588" })).toBe("day");
    expect(modeOf({ base: "#101018", panel: "#181828", accent: "#88aaff" })).toBe("night");
    expect(tame({ base: "#fff8f0", panel: "#ffffff", accent: "#225588" }).base).toBe("#fff8f0");
  });

  it("carries an old choice over", () => {
    expect(startingId("day", "nord", false)).toBe("daylight");
    expect(startingId("night", "nord", false)).toBe("nord");
    expect(startingId("night", "kanagawa", false)).toBe("rosepine");
    expect(startingId("night", null, false)).toBe("rosepine");
    expect(startingId("sage", null, false)).toBe("sage");
    expect(startingId(null, null, true)).toBe("daylight");
  });
});

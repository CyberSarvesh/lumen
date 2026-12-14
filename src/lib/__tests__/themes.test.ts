import { describe, expect, it } from "vitest";
import { contrast, tame, THEMES, tokens } from "../themes";

const readable = (t: Record<string, string>) => {
  expect(contrast(t["--text"], t["--bg"])).toBeGreaterThanOrEqual(7);
  expect(contrast(t["--text-faint"], t["--surface-raised"])).toBeGreaterThanOrEqual(4.5);
  expect(contrast(t["--accent-ink"], t["--accent"])).toBeGreaterThanOrEqual(4.5);
  expect(contrast(t["--accent"], t["--surface-raised"])).toBeGreaterThanOrEqual(3);
};

describe("three-colour themes", () => {
  it.each(THEMES.map((t) => [t.name, t] as const))("%s is readable and left as published", (_, theme) => {
    readable(tokens(theme));
    expect(tame(theme)).toEqual({ base: theme.base, panel: theme.panel, accent: theme.accent });
  });

  it.each([
    ["all white", { base: "#ffffff", panel: "#ffffff", accent: "#ffffff" }],
    ["all black", { base: "#000000", panel: "#000000", accent: "#000000" }],
    ["clashing", { base: "#ff0000", panel: "#00ff00", accent: "#0000ff" }],
  ])("keeps %s usable", (_, trio) => {
    readable(tokens(trio));
  });

  it("gives the map plain hex for the colours it reads", () => {
    const t = tokens(THEMES[0]);
    for (const name of ["--bg", "--text", "--text-soft", "--accent", "--shadow"]) expect(t[name]).toMatch(/^#[0-9a-f]{6}$/);
  });
});

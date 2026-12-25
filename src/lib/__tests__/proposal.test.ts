import { expect, it } from "vitest";
import { keptIdeas, linkCount } from "../proposal";

it("counts only what would really be added", () => {
  const idea = (name: string, rests_on: string[], on_map: string | null = null, subject = "maths") => ({ name, subject, about: "", rests_on, on_map });
  const all = [idea("Slope", [], "slope"), idea("Limit", [], null, ""), idea("Derivative", ["Slope", "Limit"]), idea("Chain Rule", ["Derivative", "Sine"])];
  const everything = keptIdeas(all, new Set(), { Limit: "physics" });
  expect(everything.map((i) => [i.name, i.subject])).toEqual([["Limit", "physics"], ["Derivative", "maths"], ["Chain Rule", "maths"]]);
  // "Sine" isn't in the document, so it is on the map.
  expect(linkCount(everything, all)).toBe(4);
  expect(linkCount(keptIdeas(all, new Set(["Limit"]), {}), all)).toBe(3);
});

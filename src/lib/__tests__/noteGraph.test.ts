import { describe, expect, it } from "vitest";
import { localGraph } from "../noteGraph";
import type { VaultNote } from "../../types/lumen";

const n = (title: string, links: string[]): VaultNote => ({
  path: `${title.toLowerCase()}.md`,
  title,
  concept: null,
  tags: [],
  links,
  content: "",
  body: "",
  updated_at: "",
});

describe("local note graph", () => {
  const gd = n("Gradient Descent", ["Derivative", "Loss Function", "Gradient Descent"]);
  const notes = [gd, n("Derivative", ["Slope"]), n("Backprop", ["gradient descent", "Derivative"]), n("Loss Function", ["Gradient Descent"])];

  it("finds links out, backlinks and both, and ignores self-links", () => {
    const g = localGraph(gd, notes, 200, 160);
    const ties = Object.fromEntries(g.nodes.map((x) => [x.title, x.tie]));
    expect(ties).toEqual({ "Gradient Descent": "self", "Loss Function": "both", Derivative: "out", Backprop: "back" });
  });

  it("places backlinks left, links out right, both on top", () => {
    const g = localGraph(gd, notes, 200, 160);
    const at = (t: string) => g.nodes.find((x) => x.title === t)!;
    expect(at("Backprop").x).toBeLessThan(100);
    expect(at("Derivative").x).toBeGreaterThan(100);
    expect(at("Loss Function").y).toBeLessThan(80);
    for (const x of g.nodes) {
      expect(x.x).toBeGreaterThanOrEqual(0);
      expect(x.x).toBeLessThanOrEqual(200);
    }
  });

  it("draws spokes and ties between neighbours, marks missing notes", () => {
    const g = localGraph(n("Lonely", ["Ghost"]), notes, 200, 160);
    expect(g.nodes.find((x) => x.title === "Ghost")!.exists).toBe(false);
    const full = localGraph(gd, notes, 200, 160);
    expect(full.edges).toContainEqual(["backprop", "derivative"]);
    expect(full.edges.filter(([a]) => a === "gradient descent")).toHaveLength(3);
  });

  it("answers to the idea's name as well as the title", () => {
    const note = n("GD notes", []);
    const g = localGraph(note, [note, n("Backprop", ["Gradient Descent"])], 200, 160, ["Gradient Descent"]);
    expect(g.nodes.map((x) => x.title)).toContain("Backprop");
  });
});

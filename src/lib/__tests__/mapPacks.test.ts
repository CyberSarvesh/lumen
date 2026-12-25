import { describe, expect, it } from "vitest";
import { keptFromPack, linksAmong, missingFoundations, packLinks, sharedPacks } from "../mapPacks";
import type { FullGraphResponse, GraphEdge, PackIdea } from "../../types/lumen";

const idea = (name: string, more: Partial<PackIdea> = {}): PackIdea => ({ name, subject: "physics", about: "", ...more });
const edge = (source: string, target: string, edge_type = "PREREQUISITE_OF"): GraphEdge => ({ id: `${source}-${target}`, source, target, edge_type });

describe("map packs", () => {
  it("lists every pack that comes with Lumen", () => {
    const found = sharedPacks(import.meta.glob("../../../map-packs/*.lumen.json", { query: "?raw", import: "default", eager: true }));
    expect(found.map((p) => p.title)).toEqual(expect.arrayContaining(["Mechanics", "Statistics"]));
    expect(found.every((p) => p.count > 0 && p.about)).toBe(true);
    expect(sharedPacks({ "bad.lumen.json": "{" })).toEqual([]);
  });

  it("counts only the links that will be made", () => {
    const all = [
      idea("Slope", { on_map: "slope", related_to: ["Force"] }),
      idea("Mass"),
      idea("Force", { rests_on: ["Mass", "Slope"], contrasts_with: ["Weight"], subject: "" }),
      idea("Weight", { rests_on: ["Mass", "Force"] }),
    ];
    expect(packLinks(all, all)).toBe(6);
    const kept = keptFromPack(all, new Set(["Mass"]), { Force: "maths" });
    expect(kept.map((i) => i.name)).toEqual(["Slope", "Force", "Weight"]);
    expect(kept[1].subject).toBe("maths");
    expect(packLinks(kept, all)).toBe(4);
  });

  it("finds what the chosen ideas rest on, all the way down", () => {
    const edges = [edge("a", "b"), edge("b", "c"), edge("x", "c", "RELATED_TO"), edge("c", "d")];
    expect(missingFoundations(edges, new Set(["c"])).sort()).toEqual(["a", "b"]);
    expect(missingFoundations(edges, new Set(["a", "b", "c"]))).toEqual([]);
    expect(linksAmong({ edges } as unknown as FullGraphResponse, new Set(["b", "c", "x"]))).toBe(2);
  });
});

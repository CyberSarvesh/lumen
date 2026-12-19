import { describe, expect, it } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { act, asReplayed, findPart, partsIn, start, type CellKind } from "../../../components/cell_explorer/model";
import { CellDiagram } from "../../../components/cell_explorer/drawing/CellDiagram";
import { manifest } from "../../../components/cell_explorer/manifest";

const ids = (kind: CellKind) => partsIn(kind).map((p) => p.id);

describe("cell explorer: the parts", () => {
  it("gives each cell the right parts", () => {
    for (const shared of ["membrane", "cytoplasm", "nucleus", "mitochondrion", "ribosome", "rough-er", "smooth-er", "golgi"]) {
      expect(ids("animal")).toContain(shared);
      expect(ids("plant")).toContain(shared);
    }
    for (const plantOnly of ["wall", "chloroplast", "vacuole"]) {
      expect(ids("plant")).toContain(plantOnly);
      expect(ids("animal")).not.toContain(plantOnly);
    }
    for (const animalOnly of ["centrioles", "lysosome"]) {
      expect(ids("animal")).toContain(animalOnly);
      expect(ids("plant")).not.toContain(animalOnly);
    }
  });

  it("finds a part by the names people use for it", () => {
    expect(findPart("Mitochondria")?.id).toBe("mitochondrion");
    expect(findPart("golgi body")?.id).toBe("golgi");
    expect(findPart("plasma membrane")?.id).toBe("membrane");
    expect(findPart("cell wall")?.id).toBe("wall");
    expect(findPart("Rough ER")?.id).toBe("rough-er");
    expect(findPart("flagellum")).toBeNull();
  });

  it("draws every part the cell has, and no part it lacks", () => {
    for (const kind of ["animal", "plant"] as const) {
      const svg = renderToStaticMarkup(createElement(CellDiagram, { kind, selected: null, lit: [], onPick: () => {} }));
      const drawn = new Set([...svg.matchAll(/data-part="([^"]+)"/g)].map((m) => m[1]));
      expect([...drawn].sort()).toEqual(ids(kind).sort());
    }
  });
});

describe("cell explorer: what the tutor and learner can do", () => {
  it("switches cell and drops a selection the new cell has no place for", () => {
    let s = act(start(), "select_part", { part: "lysosome" });
    expect(s.selected).toBe("lysosome");
    s = act(s, "set_cell", { cell: "plant" });
    expect(s).toMatchObject({ cell: "plant", selected: null });
  });

  it("moves to the cell that has the part asked for", () => {
    const s = act(start(), "select_part", { part: "chloroplast" });
    expect(s).toMatchObject({ cell: "plant", selected: "chloroplast" });
  });

  it("lights what only this cell has", () => {
    const s = act(act(start(), "set_cell", { cell: "plant" }), "show_differences", {});
    expect(s.lit.sort()).toEqual(["chloroplast", "vacuole", "wall"]);
  });

  it("asks the learner to find a part and says whether they did", () => {
    let s = act(start(), "ask_to_find", { part: "mitochondrion" });
    expect(s).toMatchObject({ target: "mitochondrion", selected: null, result: null });
    s = act(s, "guess", { part: "nucleus" });
    expect(s).toMatchObject({ result: "wrong", target: "mitochondrion", selected: "nucleus" });
    s = act(s, "guess", { part: "mitochondrion" });
    expect(s).toMatchObject({ result: "right", target: null });
  });

  it("does not ask the question again when a lesson is reopened", () => {
    const s = act(start(), asReplayed("ask_to_find"), { part: "nucleus" });
    expect(s).toMatchObject({ target: null, selected: "nucleus" });
    expect(asReplayed("set_cell")).toBe("set_cell");
  });

  it("ignores nonsense", () => {
    const s = start();
    expect(act(s, "select_part", { part: "flagellum" })).toBe(s);
    expect(act(s, "set_cell", { cell: "bacterium" })).toBe(s);
    expect(act(s, "explode", {})).toBe(s);
  });

  it("offers the tutor only actions the instrument knows", () => {
    expect(Object.keys(manifest.actions).sort()).toEqual(["annotate", "ask_to_find", "select_part", "set_cell", "show_differences"]);
    expect(manifest.subject).toBe("biology");
  });
});

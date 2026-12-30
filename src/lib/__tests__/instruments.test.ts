import { describe, expect, it } from "vitest";
import { allManifests } from "@components/index";
import { instrumentMenu } from "../instruments";

const none = () => false;
const menu = (id: string, subject: string, under: string[] = [], open: (id: string) => boolean = none) => {
  const m = instrumentMenu(allManifests, { id, subject, under }, open);
  return { shown: m.shown.map((x) => x.id), more: m.more.map((x) => x.id) };
};

describe("the instruments menu", () => {
  it("shows them all until there is a topic", () => {
    expect(instrumentMenu(allManifests, null, none)).toEqual({ shown: allManifests, more: [] });
  });

  it("puts the one made for the idea first, then those for what it rests on", () => {
    const m = menu("gradient-descent", "ai", ["derivative"]);
    expect(m.shown).toEqual(["gradient_descent", "function_plotter", "attention_lab", "next_word", "tiny_network"]);
    expect(m.more).toHaveLength(allManifests.length - 5);
  });

  it("goes by subject for an idea no instrument was made for", () => {
    expect(menu("my-own-idea", "chemistry").shown).toEqual(["reaction_kinetics"]);
    expect(menu("my-own-idea", "history").shown).toEqual([]);
  });

  it("keeps one that is in the lesson in sight", () => {
    const m = menu("cell", "biology", [], (id) => id === "projectile_lab");
    expect(m.shown).toEqual(["cell_explorer", "selection_lab", "projectile_lab"]);
    expect(m.more).not.toContain("projectile_lab");
  });
});

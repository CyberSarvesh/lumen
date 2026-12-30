import type { ComponentManifest } from "../types";

export const manifest: ComponentManifest = {
  id: "selection_lab",
  title: "Natural Selection",
  subject: "biology",
  description:
    "Sixty beetles on the ground, and birds that find the ones that stand out. The ones left have young, which fill the gaps and take after a parent, a little lighter or darker at random. No beetle ever changes colour, yet the population comes to match the ground. Turn off the differences and it never does; take the birds away and it wanders. A model: real beetles have two parents, and are caught for other reasons too.",
  concepts: ["natural-selection", "population-growth", "mendelian-genetics", "dna"],
  state: { ground: "light", birds: true, theyDiffer: true, generation: 0, averageShade: 0.25, darkest: 0.5 },
  actions: {
    set_ground: { args: { shade: "string" }, desc: "'light', 'middle' or 'dark' ground. The beetles stay as they are" },
    set_birds: { args: { on: "boolean" }, desc: "With birds that hunt by sight, or without (a few beetles then die by chance, whatever their colour)" },
    set_variety: { args: { on: "boolean" }, desc: "Beetles that differ, with young a little unlike their parents; or all alike and copied exactly. Starts a new population" },
    pass_generations: { args: { count: "number" }, desc: "Let this many generations pass (1 to 60 in all). About 25 are enough for a full change" },
    new_population: { args: {}, desc: "Start again with the first beetles, which are mostly light" },
    annotate: { args: { text: "string" }, desc: "Show a short note under the controls" },
  },
  events: ["generations_passed", "param_changed"],
};

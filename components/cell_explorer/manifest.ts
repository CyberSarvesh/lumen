import type { ComponentManifest } from "../types";

export const manifest: ComponentManifest = {
  id: "cell_explorer",
  title: "Cell Explorer",
  subject: "biology",
  description:
    "Labelled animal and plant cells. Click a part to see what it does, light up what only one kind of cell has, or ask the learner to find a part. Parts: cell wall, cell membrane, cytoplasm, nucleus, mitochondrion, chloroplast, central vacuole, rough ER, smooth ER, Golgi apparatus, ribosomes, lysosome, centrioles.",
  concepts: ["cell", "cell-membrane", "cellular-respiration", "photosynthesis", "dna", "protein-synthesis"],
  state: { cell: "animal", selected: null, lit: [], target: null, result: null },
  actions: {
    set_cell: { args: { cell: "string" }, desc: "Show the 'animal' or 'plant' cell" },
    select_part: { args: { part: "string" }, desc: "Highlight a part by name and show what it does, switching cell if needed" },
    show_differences: { args: {}, desc: "Light up the parts only the cell on screen has" },
    ask_to_find: { args: { part: "string" }, desc: "Ask the learner to click this part; names are hidden until they try. Do not give away where it is" },
    annotate: { args: { text: "string" }, desc: "Show a short callout under the cell. A selected part already shows what it does, so add a link to the lesson or a question instead of repeating it" },
  },
  events: ["part_picked", "guess_made"],
};

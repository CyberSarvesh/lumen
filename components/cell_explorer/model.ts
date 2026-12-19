// The cell explorer's facts and rules: which parts each cell has, what they do,
// and how the learner's clicks and the tutor's actions change what is shown.

export type CellKind = "animal" | "plant";

export interface Part {
  id: string;
  name: string;
  /** Other names people use for it, lower case. */
  also: string[];
  cells: CellKind[];
  job: string;
}

const BOTH: CellKind[] = ["animal", "plant"];

export const PARTS: Part[] = [
  { id: "wall", name: "Cell wall", also: [], cells: ["plant"], job: "A stiff layer of cellulose outside the membrane. It holds the cell's shape and stops it bursting as water flows in." },
  { id: "membrane", name: "Cell membrane", also: ["plasma membrane", "membrane"], cells: BOTH, job: "A double layer of lipids with proteins in it. It controls what gets in and out." },
  { id: "cytoplasm", name: "Cytoplasm", also: ["cytosol"], cells: BOTH, job: "The watery gel filling the cell, where many reactions happen. Glucose starts being broken down here (glycolysis)." },
  { id: "nucleus", name: "Nucleus", also: [], cells: BOTH, job: "Holds most of the cell's DNA. Genes are copied into messenger RNA here. The darker spot, the nucleolus, builds the parts of ribosomes." },
  { id: "mitochondrion", name: "Mitochondrion", also: ["mitochondria"], cells: BOTH, job: "Where most of the cell's ATP is made, by respiration using oxygen. The inner membrane is folded to give more room to work." },
  { id: "chloroplast", name: "Chloroplast", also: ["chloroplasts"], cells: ["plant"], job: "Captures light and uses it to turn CO2 and water into sugar, releasing oxygen (photosynthesis)." },
  { id: "vacuole", name: "Central vacuole", also: ["vacuole", "large vacuole"], cells: ["plant"], job: "A large bag of watery sap. Its pressure against the wall keeps the plant firm; a wilting plant has lost that pressure." },
  { id: "rough-er", name: "Rough endoplasmic reticulum", also: ["rough er", "rer", "rough endoplasmic reticulum"], cells: BOTH, job: "Folded membranes studded with ribosomes. Proteins bound for membranes or for export are made into it and folded." },
  { id: "smooth-er", name: "Smooth endoplasmic reticulum", also: ["smooth er", "ser"], cells: BOTH, job: "Membrane tubes without ribosomes. It makes lipids and, in some cells, breaks down toxins or stores calcium." },
  { id: "golgi", name: "Golgi apparatus", also: ["golgi", "golgi body", "golgi complex"], cells: BOTH, job: "A stack of flat sacs that modifies, sorts and packages proteins and lipids, then sends them on in small bubbles." },
  { id: "ribosome", name: "Ribosomes", also: ["ribosome"], cells: BOTH, job: "Small machines that read messenger RNA and join amino acids into proteins. Some float free, some sit on the rough ER." },
  { id: "lysosome", name: "Lysosome", also: ["lysosomes"], cells: ["animal"], job: "A bag of digestive enzymes that breaks down worn-out parts and things the cell has taken in. In plants the vacuole does much of this." },
  { id: "centrioles", name: "Centrioles", also: ["centriole", "centrosome"], cells: ["animal"], job: "A pair of short cylinders of microtubules that help organise the fibres pulling chromosomes apart. Flowering plants manage without them." },
];

export const partsIn = (kind: CellKind): Part[] => PARTS.filter((p) => p.cells.includes(kind));

export function findPart(name: unknown): Part | null {
  if (typeof name !== "string") return null;
  const n = name.trim().toLowerCase().replace(/_/g, " ");
  return PARTS.find((p) => p.id === n || p.name.toLowerCase() === n || p.also.includes(n)) ?? null;
}

export interface State {
  cell: CellKind;
  selected: string | null;
  /** Parts lit up together, e.g. the ones only this cell has. */
  lit: string[];
  /** The part the learner has been asked to find. */
  target: string | null;
  result: "right" | "wrong" | null;
  note: string | null;
}

export const start = (): State => ({ cell: "animal", selected: null, lit: [], target: null, result: null, note: null });

/** The cell to show so that `part` is in it. */
const cellWith = (part: Part, now: CellKind): CellKind => (part.cells.includes(now) ? now : part.cells[0]);

/** A reopened lesson shows the part it had asked for; the learner is not quizzed again. */
export const asReplayed = (action: string): string => (action === "ask_to_find" ? "select_part" : action);

export function act(s: State, action: string, args: Record<string, unknown>): State {
  if (action === "set_cell") {
    const cell = args.cell;
    if (cell !== "animal" && cell !== "plant") return s;
    return { ...start(), cell };
  }
  if (action === "show_differences") {
    const lit = partsIn(s.cell).filter((p) => p.cells.length === 1).map((p) => p.id);
    return { ...s, lit, selected: null, target: null, result: null };
  }
  if (action === "annotate") return typeof args.text === "string" ? { ...s, note: args.text } : s;

  const part = findPart(args.part);
  if (!part) return s;
  if (action === "select_part") return { ...s, cell: cellWith(part, s.cell), selected: part.id, lit: [], target: null, result: null };
  if (action === "ask_to_find") return { ...start(), cell: cellWith(part, s.cell), target: part.id };
  if (action === "guess" && s.target) {
    const right = part.id === s.target;
    return { ...s, selected: part.id, result: right ? "right" : "wrong", target: right ? null : s.target };
  }
  return s;
}

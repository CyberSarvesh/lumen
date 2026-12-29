// Dataset packs for the browser preview: which snapshot the map, lesson, notes and
// vault are served from. The desktop app never reads this; it has its own store.

export type PackId = "seeded" | "ml-starter" | "blank" | "mine";

export interface DemoPack {
  id: PackId;
  name: string;
  blurb: string;
  /** Snapshot under /public, or null for an empty map. */
  url: string | null;
  /** Which seed notes from /vault the pack starts with (by note file name). */
  vault: (file: string, concept: string | null) => boolean;
  /** Whether the pack opens on the sample lesson in demoLesson.ts. */
  sampleLesson: boolean;
  /** The idea the lesson starts on when there is no sample lesson. */
  focus?: string;
}

export const PACKS: DemoPack[] = [
  {
    id: "seeded",
    name: "Maya",
    blurb: "100 ideas across five subjects, with lessons, notes and two mix-ups.",
    url: `${import.meta.env.BASE_URL}demo/lumen-demo.json`,
    vault: () => true,
    sampleLesson: true,
  },
  {
    id: "ml-starter",
    name: "A newer learner",
    blurb: "38 ideas about AI. No lessons yet.",
    url: `${import.meta.env.BASE_URL}demo/lumen-ml-starter.json`,
    vault: (_file, concept) => concept === "gradient-descent",
    sampleLesson: false,
    focus: "gradient-descent",
  },
];

/** Yours, once "Find my starting sky" has made one: every idea, lit by your answers. */
export const MY_PACK: DemoPack = {
  id: "mine",
  name: "You",
  blurb: "The sky you lit. Kept in this browser.",
  url: PACKS[0].url,
  vault: () => false,
  sampleLesson: false,
};

/** Not offered in the list: "Start from blank" puts the preview here. */
export const BLANK_PACK: DemoPack = {
  id: "blank",
  name: "Blank",
  blurb: "An empty map.",
  url: null,
  vault: () => false,
  sampleLesson: false,
};

const KEY = "lumen.previewPack";

export function currentPack(): DemoPack {
  let id: string | null = null;
  try {
    id = localStorage.getItem(KEY);
  } catch {
    /* storage unavailable: use the default */
  }
  if (id === "blank") return BLANK_PACK;
  if (id === "mine") return MY_PACK;
  return PACKS.find((p) => p.id === id) ?? PACKS[0];
}

export function setCurrentPack(id: PackId) {
  localStorage.setItem(KEY, id);
}

/** Storage key for something kept per pack; the seeded pack keeps the original names. */
export function packKey(base: string): string {
  const id = currentPack().id;
  return id === "seeded" ? base : `${base}.${id}`;
}

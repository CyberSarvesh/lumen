// Dataset packs for the browser preview: which snapshot the map, lesson, notes and
// vault are served from. The desktop app never reads this; it has its own store.

export type PackId = "seeded" | "ml-starter" | "blank";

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
    name: "Seeded learner",
    blurb: "78 ideas across maths, physics, chemistry, biology and AI, with sessions, notes and open misconceptions.",
    url: `${import.meta.env.BASE_URL}demo/lumen-demo.json`,
    vault: () => true,
    sampleLesson: true,
  },
  {
    id: "ml-starter",
    name: "AI/ML starter",
    blurb: "16 AI ideas, as a newer learner holds them. No sessions yet.",
    url: `${import.meta.env.BASE_URL}demo/lumen-ml-starter.json`,
    vault: (_file, concept) => concept === "gradient-descent",
    sampleLesson: false,
    focus: "gradient-descent",
  },
];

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

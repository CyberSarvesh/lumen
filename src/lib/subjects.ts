// Every subject Lumen teaches, in one place. The backend's list is
// graph/packs.rs SUBJECTS; keep the two in step. A new subject is an entry
// here plus a pack in data/packs/<id>.cypher. (AI's is only what the seed lacks.)

export interface Subject {
  id: string;
  /** Full name: filters, labels on the map. */
  label: string;
  /** Short name: chips and tight spaces. */
  short: string;
}

/** In the order the app lists them. */
export const SUBJECTS: readonly Subject[] = [
  { id: "maths", label: "Mathematics", short: "Maths" },
  { id: "physics", label: "Physics", short: "Physics" },
  { id: "chemistry", label: "Chemistry", short: "Chemistry" },
  { id: "biology", label: "Biology", short: "Biology" },
  { id: "ai", label: "AI & ML", short: "AI" },
];

export const SUBJECT_IDS: readonly string[] = SUBJECTS.map((s) => s.id);

/**
 * Clockwise round the radial map, from the top. Neighbours share the most:
 * maths sits between physics and AI; below, chemistry sits between physics and
 * biology, and biology between chemistry and AI.
 * With three subjects present this is the old maths / AI / physics dial.
 */
export const RING_ORDER: readonly string[] = ["maths", "ai", "biology", "chemistry", "physics"];

const byId = new Map(SUBJECTS.map((s) => [s.id, s]));

export const subjectLabel = (id: string): string => byId.get(id)?.label ?? id;
export const subjectShort = (id: string): string => byId.get(id)?.short ?? id;
export const isSubject = (id: string): boolean => byId.has(id);

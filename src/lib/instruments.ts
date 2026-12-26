// Which instruments suit what the lesson is about, for the menu beside it.
import type { ComponentManifest } from "@components/types";

export interface Topic {
  /** The idea being taught, or the goal. */
  id: string;
  subject: string;
  /** What it rests on. */
  under: string[];
}

/** Made for this idea, then for something it rests on, then for its subject. */
function fit(m: ComponentManifest, t: Topic): number {
  if (m.concepts.includes(t.id)) return 3;
  if (t.under.some((id) => m.concepts.includes(id))) return 2;
  return m.subject === t.subject ? 1 : 0;
}

/**
 * The menu: the ones that fit, best first, then the rest. One already in the
 * lesson is never tucked away, since the menu is how you get back to it.
 * With no topic yet, they all fit.
 */
export function instrumentMenu(all: ComponentManifest[], topic: Topic | null, open: (id: string) => boolean): { shown: ComponentManifest[]; more: ComponentManifest[] } {
  if (!topic) return { shown: all, more: [] };
  const score = new Map(all.map((m) => [m.id, fit(m, topic)]));
  const best = [...all].sort((a, b) => score.get(b.id)! - score.get(a.id)!);
  const here = (m: ComponentManifest) => score.get(m.id)! > 0 || open(m.id);
  return { shown: best.filter(here), more: best.filter((m) => !here(m)) };
}

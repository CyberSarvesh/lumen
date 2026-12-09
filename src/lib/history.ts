// Mastery over time. The desktop app records a point for every change in Relate
// (inside the same transaction as the change); the browser preview keeps its own
// points in memory so the same views work there.
import type { MasteryPoint } from "../types/lumen";

const preview: MasteryPoint[] = [];

export function recordPreviewPoint(p: Omit<MasteryPoint, "at"> & { at?: string }) {
  preview.push({ ...p, at: p.at ?? new Date().toISOString() });
}

export function previewHistory(conceptId?: string | null): MasteryPoint[] {
  return conceptId ? preview.filter((p) => p.concept_id === conceptId) : [...preview];
}

/** Mastery of `conceptId` as it stood at `when`, from its recorded history. */
export function masteryAt(points: MasteryPoint[], conceptId: string, when: Date, now: number): number {
  const mine = points.filter((p) => p.concept_id === conceptId);
  if (mine.length === 0) return now;
  const t = when.getTime();
  let last: MasteryPoint | null = null;
  for (const p of mine) {
    if (new Date(p.at).getTime() <= t) last = p;
    else break;
  }
  // Before the first recorded change, it was whatever that change started from.
  return last ? last.mastery : Math.max(0, Math.min(1, mine[0].mastery - mine[0].delta));
}

/** The end of the day a session page was written, so "then" includes that session. */
export function endOfDay(date: string): Date | null {
  const d = new Date(date);
  if (isNaN(d.getTime())) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(date.trim())) d.setHours(23, 59, 59, 999);
  return d;
}

/** Forget the preview's points (switching dataset packs, or starting from blank). */
export function clearPreviewHistory() {
  preview.length = 0;
}

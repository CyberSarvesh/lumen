import { proseOnly } from "./vault";

// Explain it back: the same rubric the Rust Assessor uses (agent/assessor.rs),
// so the browser preview grades exactly as the desktop app does. Keep in step.

/** What a note says matters: its links, **bold** phrases and section headings. */
export function keyPoints(noteBody: string): string[] {
  const out: string[] = [];
  const push = (raw: string) => {
    const t = raw.trim().replace(/^[*_:.]+|[*_:.]+$/g, "");
    if ((t.match(/[\p{L}\p{N}]/gu) ?? []).length < 3) return;
    if (!out.some((o) => o.toLowerCase() === t.toLowerCase())) out.push(t);
  };
  for (const line of proseOnly(noteBody).split(/\r?\n/)) {
    const l = line.trim();
    const h = l.match(/^#{2,3} (.+)$/);
    if (h) push(h[1]);
    for (const m of l.matchAll(/\[\[([^\]]+)\]\]/g)) push(m[1].split(/[|#]/)[0]);
    for (const m of l.matchAll(/\*\*([^*]+)\*\*/g)) push(m[1]);
  }
  return out;
}

const words = (s: string) => s.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean);
const STOP = new Set(["the", "and", "for", "with", "from", "into", "that", "this", "its", "of", "a", "an", "to", "in", "on", "is"]);

/** Covered when at least 60% of the point's meaningful words appear, by stem. */
export function covers(explanation: string, point: string): boolean {
  const said = words(explanation);
  const wanted = words(point).filter((w) => [...w].length >= 3 && !STOP.has(w));
  if (!wanted.length) return false;
  const hits = wanted.filter((w) => {
    const s = [...w].slice(0, 5).join("");
    return said.some((x) => x.startsWith(s) || ([...x].length >= 4 && w.startsWith(x)));
  }).length;
  return hits * 10 >= wanted.length * 6;
}

export function scoreExplanation(noteBody: string, explanation: string) {
  const points = keyPoints(noteBody);
  const covered = points.filter((p) => covers(explanation, p));
  const missed = points.filter((p) => !covers(explanation, p));
  const n = words(explanation).length;
  const tooShort = n < 15;
  let score = points.length === 0 ? Math.min(n / 40, 0.6) : covered.length / points.length;
  if (tooShort) score = Math.min(score, 0.3);
  return { score, covered, missed, tooShort };
}

export function explainDelta(score: number): number {
  return score >= 0.75 ? 0.1 : score >= 0.5 ? 0.05 : score >= 0.25 ? 0 : -0.03;
}

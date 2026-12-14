import { proseOnly } from "./vault";

// Explain it back: the same rubric the Rust Assessor uses (agent/assessor.rs),
// so the browser preview grades exactly as the desktop app does. Keep in step.

/** What a note marks as mattering: its links, **bold** phrases and section headings. Embeds are not ideas. */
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
    for (const m of l.matchAll(/(!?)\[\[([^\]]+)\]\]/g)) if (!m[1]) push(m[2].split(/[|#]/)[0]);
    for (const m of l.matchAll(/\*\*([^*]+)\*\*/g)) push(m[1]);
  }
  return out;
}

const words = (s: string) => s.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean);
const STOP = new Set(["the", "and", "for", "with", "from", "into", "that", "this", "its", "of", "a", "an", "to", "in", "on", "is"]);

/** Words too common to say anything about a note. */
const COMMON = new Set(
  `
  about above after again against also among another because been before being
  below between both called cannot could does doing done down during each
  either else even ever every example first from further gets give given
  goes have having here hers himself however into itself just keep know
  like made make makes many mean means more most much must near
  need needs never next none note notes once only onto other ought
  ours over same second shall should since some something such take takes
  taken than that their theirs them then there these they thing things
  this those through thus time times together under until upon used uses
  using very want well were what when where whether which while whom
  whose will with within without would your yours unless almost often always really quite
  `
    .trim()
    .split(/\s+/)
);

/**
 * For a note that marks nothing: the words it leans on most, up to five. The
 * title's own words don't count, since naming the idea isn't explaining it.
 */
function mainWords(noteBody: string, title: string): string[] {
  const stem = (w: string) => [...w].slice(0, 5).join("");
  const named = new Set(words(title).map(stem));
  // A Map keeps the order first seen, and the sort below is stable.
  const seen = new Map<string, { word: string; times: number }>();
  for (const token of proseOnly(noteBody).split(/\s+/)) {
    // Web addresses, pictures and maths commands are not words.
    if (token.includes("://") || token.includes("\\") || token.includes("![")) continue;
    for (const word of words(token)) {
      if (!/^\p{L}{4,}$/u.test(word) || COMMON.has(word) || named.has(stem(word))) continue;
      const found = seen.get(stem(word));
      if (found) found.times++;
      else seen.set(stem(word), { word, times: 1 });
    }
  }
  return [...seen.values()]
    .sort((a, b) => b.times - a.times)
    .slice(0, 5)
    .map((s) => s.word);
}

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

export function scoreExplanation(noteBody: string, explanation: string, title = "") {
  let points = keyPoints(noteBody);
  if (!points.length) points = mainWords(noteBody, title);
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

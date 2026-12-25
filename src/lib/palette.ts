// Ctrl+K ranking: ideas on the map, notes in the vault, and actions, in one list.
import type { ConceptNode, VaultNote } from "../types/lumen";

export interface PaletteActionLike {
  id: string;
  label: string;
  /** Left out until the learner types something that finds it. */
  quiet?: boolean;
}

export type PaletteRow<A extends PaletteActionLike> =
  | { kind: "action"; a: A; s: number }
  | { kind: "concept"; c: ConceptNode; s: number }
  | { kind: "note"; n: VaultNote; s: number; snippet: string | null };

/** 3: starts with it, 2: a word starts with it, 1: contains it, 0: no match. */
export function matchScore(text: string, needle: string): number {
  const h = text.toLowerCase();
  if (!needle) return 1;
  if (h.startsWith(needle)) return 3;
  if (h.split(/[\s\-–—(]+/).some((w) => w.startsWith(needle))) return 2;
  return h.includes(needle) ? 1 : 0;
}

/** The line of a note's body that mentions the needle, plain, for context. */
export function snippetOf(body: string, needle: string): string | null {
  if (needle.length < 3) return null;
  const line = body.split(/\r?\n/).find((l) => l.toLowerCase().includes(needle));
  if (!line) return null;
  const plain = line
    .replace(/\[\[([^\]|#]+)(?:[|#]([^\]]*))?\]\]/g, (_, t, a) => a ?? t)
    .replace(/[*_`#>]+/g, "")
    .replace(/\$+/g, "")
    .trim();
  const i = plain.toLowerCase().indexOf(needle);
  if (i < 0) return plain.slice(0, 70);
  const from = Math.max(0, i - 24);
  return `${from > 0 ? "…" : ""}${plain.slice(from, from + 70)}${from + 70 < plain.length ? "…" : ""}`;
}

export function rankPalette<A extends PaletteActionLike>(
  query: string,
  concepts: ConceptNode[],
  notes: VaultNote[],
  actions: A[]
): PaletteRow<A>[] {
  const needle = query.trim().toLowerCase();
  const acts: PaletteRow<A>[] = actions
    .map((a) => ({ kind: "action" as const, a, s: matchScore(a.label, needle) }))
    .filter((r) => r.s > 0 && (needle || !r.a.quiet));
  if (!needle) {
    const cons = [...concepts]
      .sort((x, y) => y.importance - x.importance || x.name.localeCompare(y.name))
      .slice(0, 6)
      .map((c) => ({ kind: "concept" as const, c, s: 1 }));
    const recent = [...notes]
      .sort((x, y) => (y.updated_at ?? "").localeCompare(x.updated_at ?? ""))
      .slice(0, 3)
      .map((n) => ({ kind: "note" as const, n, s: 1, snippet: null }));
    return [...acts, ...cons, ...recent];
  }
  const cons = concepts
    .map((c) => ({ kind: "concept" as const, c, s: matchScore(c.name, needle), tie: c.importance }))
    .filter((r) => r.s > 0);
  const ns = notes
    .map((n) => {
      const t = matchScore(n.title, needle);
      // A title match ranks with ideas; a mention in the body ranks below both.
      const inBody = !t && needle.length >= 3 && n.body.toLowerCase().includes(needle);
      return { kind: "note" as const, n, s: t || (inBody ? 0.5 : 0), snippet: t ? null : snippetOf(n.body, needle), tie: 0.55 };
    })
    .filter((r) => r.s > 0);
  const found = [...cons, ...ns]
    .sort((x, y) => {
      if (y.s !== x.s) return y.s - x.s;
      // an idea and its own note side by side: the idea first
      if (x.kind !== y.kind) return x.kind === "concept" ? -1 : 1;
      return y.tie - x.tie;
    })
    .slice(0, 14)
    .map(({ tie: _tie, ...r }) => r as PaletteRow<A>);
  return [...found, ...acts];
}

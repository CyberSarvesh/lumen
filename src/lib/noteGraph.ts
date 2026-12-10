// The local note graph: the open note, the notes and ideas it links to and the
// notes that link back, laid out on a ring around it. Pure, so it can be tested.
import type { VaultNote } from "../types/lumen";

export type Tie = "out" | "back" | "both";

export interface LocalNode {
  key: string; // lower-cased title
  title: string;
  tie: Tie | "self";
  /** A note exists for it (otherwise following the link creates one). */
  exists: boolean;
  x: number;
  y: number;
}

export interface LocalGraph {
  nodes: LocalNode[];
  /** Pairs of node keys; the first is always the centre for spokes. */
  edges: [string, string][];
}

const lc = (s: string) => s.trim().toLowerCase();

/**
 * Lay out the neighbourhood of `note` in a box of `w` x `h`, centred.
 * Backlinks sit on the left, links out on the right, and notes tied both ways
 * at the top, so the direction of a tie can be read from where it sits.
 * `alsoKnownAs` lets a note answer to its idea's name as well as its title.
 */
export function localGraph(note: VaultNote, notes: VaultNote[], w: number, h: number, alsoKnownAs: string[] = []): LocalGraph {
  const self = lc(note.title);
  const selfNames = new Set([self, ...alsoKnownAs.map(lc)]);
  const byKey = new Map(notes.map((n) => [lc(n.title), n]));
  const ties = new Map<string, { title: string; out: boolean; back: boolean }>();
  for (const l of note.links) {
    const k = lc(l);
    if (selfNames.has(k)) continue;
    ties.set(k, { title: byKey.get(k)?.title ?? l.trim(), out: true, back: false });
  }
  for (const n of notes) {
    if (n.path === note.path) continue;
    if (n.links.some((l) => selfNames.has(lc(l)))) {
      const k = lc(n.title);
      const t = ties.get(k);
      if (t) t.back = true;
      else ties.set(k, { title: n.title, out: false, back: true });
    }
  }
  const tie = (t: { out: boolean; back: boolean }): Tie => (t.out && t.back ? "both" : t.out ? "out" : "back");
  const order: Record<Tie, number> = { both: 0, out: 1, back: 2 };
  const list = [...ties.entries()]
    .map(([key, t]) => ({ key, title: t.title, tie: tie(t) }))
    .sort((a, b) => order[a.tie] - order[b.tie] || a.title.localeCompare(b.title));

  const cx = w / 2;
  const cy = h / 2;
  const r = Math.min(w, h) / 2 - 22;
  // Each group gets an arc: both around the top, out on the right, back on the left.
  const arcs: Record<Tie, [number, number]> = {
    both: [-Math.PI * 0.75, -Math.PI * 0.25],
    out: [-Math.PI * 0.2, Math.PI * 0.45],
    back: [Math.PI * 0.55, Math.PI * 1.2],
  };
  const groups: Record<Tie, typeof list> = { both: [], out: [], back: [] };
  for (const n of list) groups[n.tie].push(n);
  // Any group that is empty lends its arc to the others: with one group only,
  // spread it all round.
  const used = (Object.keys(groups) as Tie[]).filter((k) => groups[k].length);
  const nodes: LocalNode[] = [{ key: self, title: note.title, tie: "self", exists: true, x: cx, y: cy }];
  if (used.length === 1) {
    const g = groups[used[0]];
    g.forEach((n, i) => {
      const a = -Math.PI / 2 + (i / g.length) * Math.PI * 2;
      nodes.push({ ...n, exists: byKey.has(n.key), x: cx + r * Math.cos(a), y: cy + r * Math.sin(a) });
    });
  } else {
    for (const k of used) {
      const g = groups[k];
      const [a0, a1] = arcs[k];
      g.forEach((n, i) => {
        const a = g.length === 1 ? (a0 + a1) / 2 : a0 + ((i + 0.5) / g.length) * (a1 - a0);
        nodes.push({ ...n, exists: byKey.has(n.key), x: cx + r * Math.cos(a), y: cy + r * Math.sin(a) });
      });
    }
  }

  const keys = new Set(nodes.map((n) => n.key));
  const edges: [string, string][] = nodes.slice(1).map((n) => [self, n.key]);
  // Ties between neighbours too, so clusters show.
  for (const n of nodes.slice(1)) {
    const src = byKey.get(n.key);
    if (!src) continue;
    for (const l of src.links) {
      const k = lc(l);
      if (k !== n.key && keys.has(k) && !selfNames.has(k) && !edges.some(([a, b]) => (a === k && b === n.key) || (a === n.key && b === k))) {
        edges.push([n.key, k]);
      }
    }
  }
  return { nodes, edges };
}

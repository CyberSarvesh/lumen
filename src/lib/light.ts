// The physics of the Lumen map: colour temperature for mastery, and a radial
// layout where foundations sit at the light source and each prerequisite step
// moves a concept one ring outward.
import type { ConceptNode, GraphEdge } from "../types/lumen";
import { RING_ORDER, subjectLabel } from "./subjects";

// ---------------------------------------------------------------------------
// Colour temperature
// ---------------------------------------------------------------------------

type RGB = [number, number, number];

function hexToRgb(hex: string): RGB {
  const h = hex.trim().replace("#", "");
  const full = h.length === 3 ? h.split("").map((c) => c + c).join("") : h;
  const n = parseInt(full, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/** Mastery stops on the blackbody ramp (see tokens.css). */
const STOPS: [number, string][] = [
  [0.0, "--k1000"],
  [0.25, "--k1800"],
  [0.45, "--k2500"],
  [0.65, "--k3500"],
  [0.85, "--k5000"],
  [1.0, "--k6500"],
];

export interface Palette {
  ramp: [number, RGB][];
  shadow: RGB;
  accent: RGB;
  text: RGB;
  textSoft: RGB;
  bg: RGB;
  line: string;
  night: boolean;
}

export function readPalette(): Palette {
  const css = getComputedStyle(document.documentElement);
  const v = (name: string) => css.getPropertyValue(name).trim();
  return {
    ramp: STOPS.map(([t, name]) => [t, hexToRgb(v(name) || "#ffffff")]),
    shadow: hexToRgb(v("--shadow") || "#8e7df7"),
    accent: hexToRgb(v("--accent") || "#ffbf7a"),
    text: hexToRgb(v("--text") || "#ede8df"),
    textSoft: hexToRgb(v("--text-soft") || "#b8bccb"),
    bg: hexToRgb(v("--bg") || "#0b0b0c"),
    line: v("--line-strong") || "rgba(236,230,220,0.18)",
    night: document.documentElement.getAttribute("data-theme") !== "day",
  };
}

/** Colour of a concept at a given mastery (0..1). */
export function temperature(p: Palette, mastery: number): RGB {
  const m = Math.min(1, Math.max(0, mastery));
  for (let i = 1; i < p.ramp.length; i++) {
    const [t1, c1] = p.ramp[i];
    const [t0, c0] = p.ramp[i - 1];
    if (m <= t1) {
      const f = (m - t0) / (t1 - t0);
      return [0, 1, 2].map((k) => Math.round(c0[k] + (c1[k] - c0[k]) * f)) as RGB;
    }
  }
  return p.ramp[p.ramp.length - 1][1];
}

export const rgba = ([r, g, b]: RGB, a: number) => `rgba(${r},${g},${b},${a})`;

/** CSS colour for a mastery value, for use in DOM (not canvas). */
export function masteryColor(mastery: number): string {
  return rgba(temperature(readPalette(), mastery), 1);
}

/** Plain-language brightness for a mastery value. */
export function masteryWord(mastery: number): string {
  if (mastery >= 0.85) return "mastered";
  if (mastery >= 0.65) return "solid";
  if (mastery >= 0.45) return "developing";
  if (mastery >= 0.25) return "faint";
  return "unlit";
}

// ---------------------------------------------------------------------------
// Radial layout
// ---------------------------------------------------------------------------

export interface PlacedConcept {
  concept: ConceptNode;
  depth: number; // prerequisite steps from the foundations
  angle: number; // radians
  x: number; // unit coordinates: radius 1 = outermost ring
  y: number;
}

export interface Layout {
  nodes: PlacedConcept[];
  byId: Map<string, PlacedConcept>;
  maxDepth: number;
  sectors: { subject: string; label: string; start: number; end: number }[];
  /** Radius of each depth ring, outermost = 1. */
  radii: number[];
}

const SECTOR_GAP = 0.22; // a dark gap between subjects
const INNER = 0.22; // radius of the foundations ring
const MIN_ARC = 0.13; // the least room between two ideas on a ring (outer ring = 1)
const APART = 0.135; // the least distance between any two ideas
const MIN_STEP = 0.075; // the least room between two rings

/**
 * Place items on a line as close to where each wants to be as possible, in
 * order, at least `gap` apart and inside [lo, hi]. This is isotonic
 * regression (pool adjacent violators) on want − i·gap, so neighbours that
 * want the same spot share it symmetrically instead of piling to one side.
 */
export function spread(items: { id: string; want: number }[], gap: number, lo = -Infinity, hi = Infinity): Map<string, number> {
  const out = new Map<string, number>();
  const n = items.length;
  if (n === 0) return out;
  const s = [...items].sort((a, b) => a.want - b.want);
  if (isFinite(lo) && isFinite(hi) && n > 1) gap = Math.min(gap, (hi - lo) / (n - 1));
  // blocks of [sum, count]
  const sums: number[] = [];
  const counts: number[] = [];
  for (let i = 0; i < n; i++) {
    sums.push(s[i].want - i * gap);
    counts.push(1);
    while (sums.length > 1) {
      const k = sums.length - 1;
      if (sums[k - 1] / counts[k - 1] <= sums[k] / counts[k]) break;
      sums[k - 1] += sums[k];
      counts[k - 1] += counts[k];
      sums.pop();
      counts.pop();
    }
  }
  const qMax = isFinite(hi) ? hi - (n - 1) * gap : Infinity;
  let i = 0;
  for (let b = 0; b < sums.length; b++) {
    const q = Math.min(qMax, Math.max(lo, sums[b] / counts[b]));
    for (let c = 0; c < counts[b]; c++, i++) out.set(s[i].id, q + i * gap);
  }
  return out;
}

export function layoutConcepts(concepts: ConceptNode[], edges: GraphEdge[]): Layout {
  const ids = new Set(concepts.map((c) => c.id));
  const prereqsOf = new Map<string, string[]>();
  const unlocksOf = new Map<string, string[]>();
  for (const e of edges) {
    if (e.edge_type !== "PREREQUISITE_OF" || !ids.has(e.source) || !ids.has(e.target)) continue;
    prereqsOf.set(e.target, [...(prereqsOf.get(e.target) ?? []), e.source]);
    unlocksOf.set(e.source, [...(unlocksOf.get(e.source) ?? []), e.target]);
  }

  // Depth = longest prerequisite chain below the concept (cycle-safe).
  const depth = new Map<string, number>();
  const visiting = new Set<string>();
  const depthOf = (id: string): number => {
    const known = depth.get(id);
    if (known !== undefined) return known;
    if (visiting.has(id)) return 0;
    visiting.add(id);
    const d = Math.max(-1, ...(prereqsOf.get(id) ?? []).map(depthOf)) + 1;
    visiting.delete(id);
    depth.set(id, d);
    return d;
  };
  concepts.forEach((c) => depthOf(c.id));
  const maxDepth = Math.max(1, ...depth.values());

  // One sector per subject on the map, round the dial in RING_ORDER from the
  // top (canvas angles: 0 = right, -π/2 = up), so a pack with fewer subjects
  // leaves no empty wedge. Subjects not in RING_ORDER come after, by name.
  const onMap = [...new Set(concepts.map((c) => c.subject))];
  const ring = [
    ...RING_ORDER.filter((s) => onMap.includes(s)),
    ...onMap.filter((s) => !RING_ORDER.includes(s)).sort(),
  ];
  if (ring.length === 0) ring.push("maths");
  const step = (2 * Math.PI) / ring.length;
  const SECTOR_SPAN = ring.length === 1 ? 2 * Math.PI - SECTOR_GAP : step - SECTOR_GAP;
  const sectors = ring.map((s, i) => {
    const center = -Math.PI / 2 + i * step;
    return { subject: s, label: subjectLabel(s), start: center - SECTOR_SPAN / 2, end: center + SECTOR_SPAN / 2 };
  });
  const sectorOf = (subject: string) => sectors.find((s) => s.subject === subject) ?? sectors[0];
  const usable = SECTOR_SPAN * 0.9;

  // Rings: the even spacing, opened out wherever a ring is too crowded for
  // its ideas to sit MIN_ARC apart, then scaled so the outer ring is 1.
  const groups = new Map<string, ConceptNode[]>(); // `${depth}|${subject}`
  for (const c of concepts) {
    const k = `${depth.get(c.id)}|${sectorOf(c.subject).subject}`;
    groups.set(k, [...(groups.get(k) ?? []), c]);
  }
  // Area-even rings: a ring's radius follows the square root of how many ideas
  // sit inside it, so the dial is equally full from the centre to the edge
  // instead of crowded in the middle and sparse at the rim.
  const radii: number[] = [];
  const perRing = Array.from({ length: maxDepth + 1 }, (_, d) =>
    concepts.filter((c) => depth.get(c.id) === d).length
  );
  const total = Math.max(1, concepts.length);
  let inside = 0;
  for (let d = 0; d <= maxDepth; d++) {
    let crowd = 0;
    for (const s of sectors) crowd = Math.max(crowd, groups.get(`${d}|${s.subject}`)?.length ?? 0);
    const need = crowd > 1 ? ((crowd - 1) * MIN_ARC) / usable : 0;
    const base = INNER + (1 - INNER) * Math.sqrt((inside + perRing[d] / 2) / total);
    radii.push(Math.max(base, need, d > 0 ? radii[d - 1] + MIN_STEP : 0));
    inside += perRing[d];
  }
  const outer = radii[maxDepth];
  for (let d = 0; d <= maxDepth; d++) radii[d] /= outer;
  const arcGap = (d: number) => MIN_ARC / outer / radii[d];

  // Where an idea elsewhere on the dial pulls one in this sector: to the near edge.
  const pullFrom = (a: number, sector: { start: number; end: number }) =>
    a >= sector.start && a <= sector.end ? a : clampAngleToward(a, sector);

  const angle = new Map<string, number>();
  const placeRing = (d: number, wantOf: (c: ConceptNode, mid: number) => number) => {
    for (const sector of sectors) {
      const ring = groups.get(`${d}|${sector.subject}`);
      if (!ring) continue;
      const mid = (sector.start + sector.end) / 2;
      // Order by where each idea wants to be (that is what keeps lines from
      // crossing), then meet halfway between that and an even share of the
      // sector, so the ring is used fully instead of clumping at one edge.
      const ordered = ring
        .map((c) => ({ id: c.id, want: wantOf(c, mid) + c.importance * 1e-4 }))
        .sort((a, b) => a.want - b.want);
      const n = ordered.length;
      const placed = spread(
        ordered.map((o, i) => ({
          id: o.id,
          want: 0.5 * o.want + 0.5 * (n === 1 ? mid : mid - usable / 2 + (usable * (i + 0.5)) / n) + i * 1e-6,
        })),
        arcGap(d),
        mid - usable / 2,
        mid + usable / 2
      );
      for (const [id, a] of placed) angle.set(id, a);
    }
  };
  // Ideas in other subjects pull only weakly, and only toward the near edge:
  // otherwise every AI idea that rests on maths crowds the shared border.
  const meanAngle = (list: string[], sector: { start: number; end: number }) => {
    let sum = 0,
      weight = 0;
    for (const p of list) {
      if (!angle.has(p)) continue;
      const a = angle.get(p)!;
      const inside = a >= sector.start && a <= sector.end;
      const w = inside ? 1 : 0.25;
      sum += pullFrom(a, sector) * w;
      weight += w;
    }
    return weight ? sum / weight : null;
  };

  // Outward first: each idea sits over what it rests on. Then a few sweeps in
  // both directions (the Sugiyama barycentre method, on rings) so foundations
  // also move under what they open, which straightens the rays and keeps
  // related ideas together instead of spread evenly for the sake of it.
  for (let d = 0; d <= maxDepth; d++)
    placeRing(d, (c, mid) => meanAngle(prereqsOf.get(c.id) ?? [], sectorOf(c.subject)) ?? mid);
  for (let pass = 0; pass < 4; pass++) {
    for (let d = maxDepth - 1; d >= 0; d--)
      placeRing(d, (c) => {
        const own = angle.get(c.id)!;
        const m = meanAngle(unlocksOf.get(c.id) ?? [], sectorOf(c.subject));
        return m === null ? own : 0.35 * own + 0.65 * m;
      });
    for (let d = 1; d <= maxDepth; d++)
      placeRing(d, (c) => {
        const own = angle.get(c.id)!;
        const m = meanAngle(prereqsOf.get(c.id) ?? [], sectorOf(c.subject));
        return m === null ? own : 0.35 * own + 0.65 * m;
      });
  }

  const nodes: PlacedConcept[] = concepts.map((c) => {
    const d = depth.get(c.id) ?? 0;
    const a = angle.get(c.id) ?? 0;
    const r = radii[d];
    return { concept: c, depth: d, angle: a, x: Math.cos(a) * r, y: Math.sin(a) * r };
  });
  easeApart(nodes);
  return { nodes, byId: new Map(nodes.map((n) => [n.concept.id, n])), maxDepth, sectors, radii };
}

/**
 * Move ideas that ended up close together apart, a little off their rings, so
 * each can be told from its neighbours. Those with room stay where they are.
 */
function easeApart(nodes: PlacedConcept[]) {
  for (let pass = 0; pass < 150; pass++) {
    let moved = false;
    for (let i = 0; i < nodes.length; i++) {
      for (let j = i + 1; j < nodes.length; j++) {
        const [a, b] = [nodes[i], nodes[j]];
        let dx = b.x - a.x;
        let dy = b.y - a.y;
        const d = Math.hypot(dx, dy);
        if (d >= APART - 1e-3) continue;
        if (d < 1e-6) [dx, dy] = [1, 0];
        const push = ((APART - d) / 2 / Math.max(d, 1e-6)) * (d < 1e-6 ? 1e-6 : 1);
        a.x -= dx * push;
        a.y -= dy * push;
        b.x += dx * push;
        b.y += dy * push;
        moved = true;
      }
    }
    // Pushed off the edge of the map: back to it, and the others make room.
    for (const n of nodes) {
      const r = Math.hypot(n.x, n.y);
      if (r > 1) {
        n.x /= r;
        n.y /= r;
      }
    }
    if (!moved) break;
  }
}

function clampAngleToward(a: number, sector: { start: number; end: number }): number {
  const mid = (sector.start + sector.end) / 2;
  let diff = a - mid;
  while (diff > Math.PI) diff -= 2 * Math.PI;
  while (diff < -Math.PI) diff += 2 * Math.PI;
  return diff < 0 ? sector.start + 0.08 : sector.end - 0.08;
}

/**
 * Misconceptions are stored as plain text, so "x0" and "f(x0)" arrive without
 * maths. Split out a variable followed by a digit (x0, x_1, θ0) so it can be
 * drawn with a real subscript: Unicode subscript digits are missing from the
 * italic serif and fall back to something that reads as "xo".
 */
export function mathParts(s: string): { text: string; sub?: string }[] {
  const out: { text: string; sub?: string }[] = [];
  const re = /\b([xyztnθ])_?(\d)\b/g;
  let last = 0;
  for (let m = re.exec(s); m; m = re.exec(s)) {
    if (m.index > last) out.push({ text: s.slice(last, m.index) });
    out.push({ text: m[1], sub: m[2] });
    last = m.index + m[0].length;
  }
  if (last < s.length) out.push({ text: s.slice(last) });
  return out;
}

/** Is angle `a` inside the arc from `start` to `end` (radians, either sign)? */
export function inArc(a: number, start: number, end: number): boolean {
  const T = Math.PI * 2;
  const span = (((end - start) % T) + T) % T;
  const off = (((a - start) % T) + T) % T;
  return off <= span;
}

/**
 * The radiant dial is a circle, sized by the height, which leaves the sides of a
 * wide window empty. Widen it into a gentle ellipse instead.
 */
export function dialStretch(width: number, height: number): number {
  return height > 0 ? Math.min(1.35, Math.max(1, width / height)) : 1;
}


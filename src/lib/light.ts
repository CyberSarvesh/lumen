// The physics of the Lumen map: colour temperature for mastery, and a radial
// layout where foundations sit at the light source and each prerequisite step
// moves a concept one ring outward.
import type { ConceptNode, GraphEdge } from "../types/lumen";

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
}

const SUBJECTS: { subject: string; label: string; center: number }[] = [
  // Canvas angles: 0 = right, -π/2 = up. Maths sits on top, between the two
  // subjects that borrow from it most.
  { subject: "maths", label: "Mathematics", center: -Math.PI / 2 },
  { subject: "ai", label: "AI & ML", center: Math.PI / 6 },
  { subject: "physics", label: "Physics", center: (5 * Math.PI) / 6 },
];
const SECTOR_SPAN = (2 * Math.PI) / 3 - 0.22; // leave a dark gap between subjects
const INNER = 0.22; // radius of the foundations ring

export function layoutConcepts(concepts: ConceptNode[], edges: GraphEdge[]): Layout {
  const ids = new Set(concepts.map((c) => c.id));
  const prereqsOf = new Map<string, string[]>();
  for (const e of edges) {
    if (e.edge_type !== "PREREQUISITE_OF" || !ids.has(e.source) || !ids.has(e.target)) continue;
    const list = prereqsOf.get(e.target) ?? [];
    list.push(e.source);
    prereqsOf.set(e.target, list);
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

  const sectors = SUBJECTS.map((s) => ({
    subject: s.subject,
    label: s.label,
    start: s.center - SECTOR_SPAN / 2,
    end: s.center + SECTOR_SPAN / 2,
  }));
  const sectorOf = (subject: string) =>
    sectors.find((s) => s.subject === subject) ?? sectors[0];

  // Place ring by ring, outward; order each ring by the mean angle of its
  // prerequisites (barycentre heuristic) so prerequisite lines stay short.
  const angle = new Map<string, number>();
  for (let d = 0; d <= maxDepth; d++) {
    for (const sector of sectors) {
      const ring = concepts.filter(
        (c) => depth.get(c.id) === d && sectorOf(c.subject).subject === sector.subject
      );
      if (ring.length === 0) continue;
      const mid = (sector.start + sector.end) / 2;
      const want = (c: ConceptNode) => {
        const parents = (prereqsOf.get(c.id) ?? []).filter((p) => angle.has(p));
        if (parents.length === 0) return mid;
        // Pull toward parents inside this sector; parents elsewhere pull to the sector edge.
        const pulls = parents.map((p) => {
          const a = angle.get(p)!;
          return a >= sector.start && a <= sector.end ? a : clampAngleToward(a, sector);
        });
        return pulls.reduce((s, a) => s + a, 0) / pulls.length;
      };
      ring
        .map((c) => ({ c, w: want(c) + c.importance * 1e-3 }))
        .sort((a, b) => a.w - b.w)
        .forEach(({ c }, i) => {
          // Spread evenly across most of the sector.
          const span = SECTOR_SPAN * 0.86;
          const a =
            ring.length === 1
              ? mid
              : mid - span / 2 + (span * (i + 0.5)) / ring.length;
          angle.set(c.id, a);
        });
    }
  }

  const nodes: PlacedConcept[] = concepts.map((c) => {
    const d = depth.get(c.id) ?? 0;
    const a = angle.get(c.id) ?? 0;
    const r = ringRadius(d, maxDepth);
    return { concept: c, depth: d, angle: a, x: Math.cos(a) * r, y: Math.sin(a) * r };
  });
  return { nodes, byId: new Map(nodes.map((n) => [n.concept.id, n])), maxDepth, sectors };
}

function clampAngleToward(a: number, sector: { start: number; end: number }): number {
  const mid = (sector.start + sector.end) / 2;
  let diff = a - mid;
  while (diff > Math.PI) diff -= 2 * Math.PI;
  while (diff < -Math.PI) diff += 2 * Math.PI;
  return diff < 0 ? sector.start + 0.08 : sector.end - 0.08;
}

/** Rings open out slightly faster near the centre, where most foundations sit. */
export function ringRadius(depth: number, maxDepth: number): number {
  return INNER + (1 - INNER) * Math.pow(depth / maxDepth, 0.85);
}

const SUB = "₀₁₂₃₄₅₆₇₈₉";

/**
 * Misconceptions are stored as plain text, so "x0" and "f(x0)" arrive without
 * maths. Turn a variable followed by a digit (x0, x_1, θ0) into a subscript.
 */
export function plainMath(s: string): string {
  return s.replace(/\b([xyztnθ])_?(\d)\b/g, (_, v: string, d: string) => v + SUB[Number(d)]);
}

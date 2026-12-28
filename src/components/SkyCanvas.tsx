// The map engine. A live canvas with a camera (pan, zoom, fly-to), three
// layouts that morph into each other (Radiant, Constellation, Ladder), node
// physics you can grab and throw, light that flows along prerequisites, and
// lenses that re-light the sky by question: what's ready, what's fading, what's
// in shadow. All per-frame state lives in refs; React only re-renders for the
// few things that change the DOM (hover cards).
import React, { forwardRef, useEffect, useImperativeHandle, useMemo, useRef, useState } from "react";
import type { ConceptNode, FullGraphResponse, LearningPathResponse } from "../types/lumen";
import {
  layoutConcepts,
  masteryWord,
  readPalette,
  rgba,
  ringAt,
  dialStretch,
  spread,
  temperature,
  type Layout,
  type Palette,
} from "../lib/light";
import { LIT, RELATION_WORDS, walk, type Analysis, type Simulation } from "../lib/graphMath";
import { SUBJECT_IDS, subjectLabel } from "../lib/subjects";
import { clearAt, liftLength, shadowLeft, type Lift } from "../lib/lift";
import { useThemeVersion } from "@components/themeVersion";

export interface Shadow {
  rootId: string;
  blocked: string[];
}

export type MapLayout = "radiant" | "constellation" | "ladder";
export type Lens = "mastery" | "frontier" | "review" | "shadows";

export interface SkyHandle {
  fit(): void;
  zoomBy(f: number): void;
  flyTo(id: string, zoomIn?: boolean): void;
  /** The neighbour of `id` lying most nearly in screen direction (dx, dy). */
  step(id: string, dx: number, dy: number): string | null;
  /** A brief flare on one idea, `k` from 0 to 1. */
  flare(id: string, k: number): void;
  isPinned(id: string): boolean;
  setPinned(id: string, pinned: boolean): void;
  unpinAll(): void;
}

interface SkyCanvasProps {
  graph: FullGraphResponse;
  analysis: Analysis;
  shadows: Shadow[];
  path: LearningPathResponse | null;
  route: string[] | null;
  routeFrom: string | null;
  selectedId: string | null;
  onSelect: (id: string | null, shift: boolean) => void;
  onContext: (id: string | null, x: number, y: number) => void;
  flashId?: string | null;
  bottomInset?: number;
  rightInset?: number;
  /** Room the column on the left takes, while it shows. */
  leftInset?: number;
  theme: string;
  layout: MapLayout;
  lens: Lens;
  trace: boolean;
  matches: Set<string> | null;
  sim: Simulation | null;
  /** Ideas close in meaning to the selected one that the map does not link yet. */
  similar?: string[];
  /** Shown instead of today's mastery while the map's history plays. */
  masteries?: Map<string, number> | null;
  /** A shadow that has just been cleared, to watch it go. */
  lift?: Lift | null;
  /** Hold the last frame: something covers the sky and wants the computer to itself. */
  still?: boolean;
}

interface Pt {
  x: number;
  y: number;
}

interface Body {
  c: ConceptNode;
  x: number;
  y: number;
  vx: number;
  vy: number;
  depth: number;
  f: number; // displayed fade, eased toward its target each frame
  m: number; // displayed mastery, eased the same way
  sx: number;
  sy: number;
  r: number;
  core: number;
  pinned: boolean;
}

/** The width of the map's left column (--head-w in app.css). */
export const HEAD_W = 296;

/** Up to this wide it is a phone or tablet: the map takes the whole width (app.css, "phones and tablets"). */
export const PHONE_W = 960;

const IGNITE_MS = 1800;
const FLASH_MS = 1400;
const WAVE_MS = 380; // per prerequisite step, for the what-if ripple
const UI_FONT = '"Instrument Sans Variable", system-ui, sans-serif';
const SERIF = '"Newsreader Variable", Georgia, serif';
const SUBJECT_ORDER = SUBJECT_IDS;

const smooth = (t: number) => {
  const c = Math.min(1, Math.max(0, t));
  return c * c * (3 - 2 * c);
};
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

function makeStars(count: number) {
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
  return Array.from({ length: count }, () => ({
    x: rnd(),
    y: rnd(),
    r: rnd() < 0.08 ? 1.2 : 0.6,
    a: 0.08 + rnd() * 0.24,
    s: 0.4 + rnd() * 1.6, // twinkle speed
    p: rnd() * Math.PI * 2,
    z: 0.02 + rnd() * 0.06, // parallax depth
  }));
}

// ---------------------------------------------------------------- layouts

function ladderTargets(concepts: ConceptNode[], radial: Layout, prereqs: Map<string, string[]>) {
  const out = new Map<string, Pt>();
  const maxDepth = radial.maxDepth;
  const W = Math.max(1.6, maxDepth * 0.46);
  const GAP = 0.16;
  const unlocks = new Map<string, string[]>();
  for (const [id, ps] of prereqs) for (const p of ps) unlocks.set(p, [...(unlocks.get(p) ?? []), id]);
  const cols: ConceptNode[][] = [];
  for (let d = 0; d <= maxDepth; d++) cols.push(concepts.filter((c) => (radial.byId.get(c.id)?.depth ?? 0) === d));
  const y = new Map<string, number>();
  const mean = (list: string[]) => {
    const known = list.filter((p) => y.has(p));
    return known.length ? known.reduce((s, p) => s + y.get(p)!, 0) / known.length : null;
  };
  const place = (d: number, want: (c: ConceptNode) => number) => {
    for (const [id, v] of spread(cols[d].map((c) => ({ id: c.id, want: want(c) + c.importance * 1e-4 })), GAP)) y.set(id, v);
  };
  // Foundations grouped by subject; then each column sits level with what it
  // rests on, and a few sweeps both ways pull foundations level with what
  // they open. Ideas sit where their lines lead instead of stacked from the middle.
  // Foundations in subject bands, centred on the subjects actually present.
  const present = SUBJECT_ORDER.filter((s) => cols[0].some((c) => c.subject === s));
  place(0, (c) => (Math.max(0, present.indexOf(c.subject)) - (present.length - 1) / 2) * 0.9);
  for (let d = 1; d <= maxDepth; d++) place(d, (c) => mean(prereqs.get(c.id) ?? []) ?? 0);
  for (let pass = 0; pass < 4; pass++) {
    for (let d = maxDepth - 1; d >= 0; d--)
      place(d, (c) => {
        const m = mean(unlocks.get(c.id) ?? []);
        return m === null ? y.get(c.id)! : 0.35 * y.get(c.id)! + 0.65 * m;
      });
    for (let d = 1; d <= maxDepth; d++)
      place(d, (c) => {
        const m = mean(prereqs.get(c.id) ?? []);
        return m === null ? y.get(c.id)! : 0.35 * y.get(c.id)! + 0.65 * m;
      });
  }
  let lo = Infinity,
    hi = -Infinity;
  for (const v of y.values()) {
    lo = Math.min(lo, v);
    hi = Math.max(hi, v);
  }
  const mid = (lo + hi) / 2;
  for (let d = 0; d <= maxDepth; d++)
    for (const c of cols[d]) out.set(c.id, { x: -W / 2 + (W * d) / maxDepth, y: y.get(c.id)! - mid });
  return { targets: out, width: W };
}

// ---------------------------------------------------------------- curves

type Cubic = [Pt, Pt, Pt, Pt];

function bez(c: Cubic, t: number): Pt {
  const u = 1 - t;
  const a = u * u * u,
    b = 3 * u * u * t,
    d = 3 * u * t * t,
    e = t * t * t;
  return {
    x: a * c[0].x + b * c[1].x + d * c[2].x + e * c[3].x,
    y: a * c[0].y + b * c[1].y + d * c[2].y + e * c[3].y,
  };
}

function strokeCubic(ctx: CanvasRenderingContext2D, c: Cubic) {
  ctx.beginPath();
  ctx.moveTo(c[0].x, c[0].y);
  ctx.bezierCurveTo(c[1].x, c[1].y, c[2].x, c[2].y, c[3].x, c[3].y);
  ctx.stroke();
}

// ---------------------------------------------------------------- component

export const SkyCanvas = forwardRef<SkyHandle, SkyCanvasProps>(function SkyCanvas(props, ref) {
  const { graph, analysis, selectedId, flashId, theme, layout, sim } = props;
  const themeVersion = useThemeVersion();
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const miniRef = useRef<HTMLCanvasElement>(null);
  const hoverCardRef = useRef<HTMLDivElement>(null);
  const P = useRef(props);
  P.current = props;

  const [hoverId, setHoverId] = useState<string | null>(null);
  const [hoverEdge, setHoverEdge] = useState<{ text: string; x: number; y: number } | null>(null);
  // Radiant: the ring under the pointer, named ("Step 3 · Mathematics") and lit.
  const [ringTip, setRingTip] = useState<{ title: string; meta: string; x: number; y: number } | null>(null);
  const ringHover = useRef<{ depth: number; subject: string | null } | null>(null);
  useEffect(() => {
    ringHover.current = null;
    setRingTip(null);
  }, [layout]);
  const hoverRef = useRef<string | null>(null);
  hoverRef.current = hoverId;

  const size = useRef({ w: 0, h: 0 });
  const bodies = useRef(new Map<string, Body>());
  const cam = useRef({ x: 0, y: 0, k: 300 });
  const camT = useRef({ x: 0, y: 0, k: 300 });
  const view = useRef({ ox: 0, oy: 0, ready: false });
  const kRef = useRef(300);
  const autoFit = useRef(true);
  const alpha = useRef(0);
  const weights = useRef({ radiant: 1, constellation: 0, ladder: 0 });
  const pal = useRef<Palette | null>(null);
  const igniteStart = useRef(performance.now());
  /** id -> when its flash starts and how strong it is (a ripple fades with distance). */
  const flashes = useRef(new Map<string, { at: number; k: number }>());
  const simStart = useRef(0);
  const fingers = useRef(new Map<number, { x: number; y: number }>());
  const drag = useRef<{
    kind: "node" | "pan" | "mini";
    id: string | null;
    x0: number;
    y0: number;
    lx: number;
    ly: number;
    moved: boolean;
  } | null>(null);
  const dragged = useRef<string | null>(null);
  const stars = useMemo(() => makeStars(190), []);
  const reduce = useMemo(() => window.matchMedia("(prefers-reduced-motion: reduce)").matches, []);

  // Layout targets, for every layout at once so switching only has to ease.
  const radial = useMemo(() => layoutConcepts(graph.concepts, graph.edges), [graph.concepts, graph.edges]);
  const ladder = useMemo(
    () => ladderTargets(graph.concepts, radial, analysis.prereqs),
    [graph.concepts, radial, analysis.prereqs]
  );
  const geo = useRef({ radial, ladder });
  geo.current = { radial, ladder };

  // Keep one body per concept; survivors keep their position across filters.
  useEffect(() => {
    const map = bodies.current;
    const keep = new Set(graph.concepts.map((c) => c.id));
    for (const id of [...map.keys()]) if (!keep.has(id)) map.delete(id);
    for (const c of graph.concepts) {
      const placed = radial.byId.get(c.id)!;
      const b = map.get(c.id);
      if (b) {
        b.c = c;
        b.depth = placed.depth;
      } else {
        const t = targetOf(c.id) ?? { x: placed.x, y: placed.y };
        map.set(c.id, {
          c,
          x: t.x,
          y: t.y,
          vx: 0,
          vy: 0,
          depth: placed.depth,
          f: 1,
          m: P.current.masteries?.get(c.id) ?? c.mastery,
          sx: 0,
          sy: 0,
          r: 10,
          core: 4,
          pinned: false,
        });
      }
    }
    autoFit.current = true;
    if (P.current.layout === "constellation") alpha.current = Math.max(alpha.current, 0.6);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [graph.concepts, radial]);

  /** How much wider than tall the dial is drawn. The inspector doesn't count, so opening it reshapes nothing. */
  function stretch() {
    const { w, h } = size.current;
    if (w <= PHONE_W) return dialStretch(w - 60, h - 150 - (P.current.bottomInset ?? 0) - 40);
    return dialStretch(w - HEAD_W - 240, h - 72 - (P.current.bottomInset ?? 0) - 90);
  }

  function targetOf(id: string): Pt | null {
    const L = P.current.layout;
    if (L === "radiant") {
      const n = geo.current.radial.byId.get(id);
      return n ? { x: n.x * stretch(), y: n.y } : null;
    }
    if (L === "ladder") return geo.current.ladder.targets.get(id) ?? null;
    return null;
  }

  useEffect(() => {
    autoFit.current = true;
    if (layout === "constellation") alpha.current = 1;
  }, [layout]);

  useEffect(() => {
    pal.current = readPalette();
  }, [theme, themeVersion]);

  useEffect(() => {
    if (!flashId) return;
    // The idea whose light changed flares, and the light ripples on through
    // what it opens, a step at a time, fading as it goes.
    const now = performance.now();
    flashes.current.set(flashId, { at: now, k: 1 });
    for (const [id, hop] of walk(analysis, flashId, "down", 3)) {
      flashes.current.set(id, { at: now + 260 + hop * WAVE_MS, k: 0.75 * Math.pow(0.7, hop - 1) });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [flashId]);

  useEffect(() => {
    simStart.current = performance.now();
  }, [sim]);

  const lift = props.lift ?? null;
  const liftStart = useRef(0);
  useEffect(() => {
    if (!lift || reduce) return;
    // On a map that is still lighting up, wait for the sky to be there.
    const start = Math.max(performance.now() + 200, igniteStart.current + IGNITE_MS * 0.8);
    liftStart.current = start;
    flashes.current.clear();
    flashes.current.set(lift.rootId, { at: start + clearAt(0) - 350, k: 1 });
    for (const [id, hop] of lift.reach) flashes.current.set(id, { at: start + clearAt(hop) - 350, k: 0.85 });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lift?.n]);

  // ------------------------------------------------------------ geometry

  const toScreen = (x: number, y: number) => ({
    x: view.current.ox + (x - cam.current.x) * cam.current.k,
    y: view.current.oy + (y - cam.current.y) * cam.current.k,
  });
  const toWorld = (sx: number, sy: number) => ({
    x: cam.current.x + (sx - view.current.ox) / cam.current.k,
    y: cam.current.y + (sy - view.current.oy) / cam.current.k,
  });

  const usable = () => {
    const { w, h } = size.current;
    const p = P.current;
    const right = p.rightInset ?? 0;
    const phone = w <= PHONE_W;
    const x0 = (phone ? 8 : 24) + (p.leftInset ?? 0);
    const x1 = w - right - (phone ? 8 : 24);
    const y0 = phone ? 104 : 92; // below the toolbar, or a phone's heading
    const y1 = h - (p.bottomInset ?? 0);
    return { x0, x1, y0, y1, ox: (x0 + x1) / 2, oy: (y0 + y1) / 2 + 10 };
  };

  const fitTarget = () => {
    const u = usable();
    const L = P.current.layout;
    let x0 = Infinity,
      y0 = Infinity,
      x1 = -Infinity,
      y1 = -Infinity;
    for (const [id, b] of bodies.current) {
      const t = targetOf(id) ?? b;
      x0 = Math.min(x0, t.x);
      x1 = Math.max(x1, t.x);
      y0 = Math.min(y0, t.y);
      y1 = Math.max(y1, t.y);
    }
    if (!isFinite(x0)) return { x: 0, y: 0, k: 300 };
    if (L === "radiant") {
      const seen = new Set([...bodies.current.values()].map((b) => b.c.subject));
      const arcs = geo.current.radial.sectors.filter((s) => seen.has(s.subject));
      if (arcs.length === 1) {
        // One subject fills its own arc, not the ring: the centre, its ideas and its name.
        const a = (arcs[0].start + arcs[0].end) / 2;
        x0 = Math.min(x0, 0, Math.cos(a) * stretch());
        x1 = Math.max(x1, 0, Math.cos(a) * stretch());
        y0 = Math.min(y0, 0, Math.sin(a));
        y1 = Math.max(y1, 0, Math.sin(a));
      } else {
        // The rings and the dial of subject names around them are part of the picture.
        x0 = Math.min(x0, -stretch());
        x1 = Math.max(x1, stretch());
        y0 = Math.min(y0, -1);
        y1 = Math.max(y1, 1);
      }
    }
    // Labels and guides are a fixed pixel size, so pad in pixels: world padding
    // shrinks with the zoom. Ladder: names hang left of the first column and
    // right of the last, step headers above.
    const pad = size.current.w <= PHONE_W
      ? { l: 22, r: 22, t: 30, b: 24 }
      : L === "ladder"
        ? { l: 150, r: 140, t: 56, b: 36 }
        : L === "radiant"
          ? { l: 96, r: 96, t: 64, b: 44 }
          : { l: 110, r: 110, t: 64, b: 36 };
    const bw = Math.max(x1 - x0, 0.01);
    const bh = Math.max(y1 - y0, 0.01);
    const k = clamp(Math.min((u.x1 - u.x0 - pad.l - pad.r) / bw, (u.y1 - u.y0 - pad.t - pad.b) / bh), 60, 2400);
    // The screen centre of the padded box, mapped back through the view origin.
    const cx = (u.x0 + pad.l + u.x1 - pad.r) / 2;
    const cy = (u.y0 + pad.t + u.y1 - pad.b) / 2;
    return { x: (x0 + x1) / 2 - (cx - u.ox) / k, y: (y0 + y1) / 2 - (cy - u.oy) / k, k };
  };

  const fit = (instant = false) => {
    const t = fitTarget();
    camT.current = { ...t };
    kRef.current = t.k;
    if (instant) cam.current = { ...t };
  };

  const zoomAt = (factor: number, sx: number, sy: number) => {
    const t = camT.current;
    const k2 = clamp(t.k * factor, 50, 5000);
    // keep the world point under the pointer fixed
    const wx = t.x + (sx - view.current.ox) / t.k;
    const wy = t.y + (sy - view.current.oy) / t.k;
    camT.current = { x: wx - (sx - view.current.ox) / k2, y: wy - (sy - view.current.oy) / k2, k: k2 };
    autoFit.current = false;
  };

  const ensureVisible = (id: string) => {
    const b = bodies.current.get(id);
    if (!b) return;
    const u = usable();
    const t = camT.current;
    const sx = u.ox + (b.x - t.x) * t.k;
    const sy = u.oy + (b.y - t.y) * t.k;
    const m = 90;
    if (sx < u.x0 + m || sx > u.x1 - m || sy < u.y0 + m || sy > u.y1 - m) {
      camT.current = { ...t, x: b.x, y: b.y };
      autoFit.current = false;
    }
  };

  useImperativeHandle(ref, () => ({
    fit: () => {
      autoFit.current = true;
      fit();
    },
    zoomBy: (f: number) => {
      const u = usable();
      zoomAt(f, u.ox, u.oy);
    },
    flyTo: (id: string, zoomIn = true) => {
      const b = bodies.current.get(id);
      if (!b) return;
      autoFit.current = false;
      camT.current = { x: b.x, y: b.y, k: zoomIn ? Math.max(camT.current.k, kRef.current * 1.7) : camT.current.k };
    },
    step: (id, dx, dy) => {
      const a = bodies.current.get(id);
      if (!a) return null;
      let best: string | null = null;
      let bestScore = Infinity;
      for (const n of P.current.analysis.neighbors.get(id) ?? []) {
        const b = bodies.current.get(n);
        if (!b) continue;
        const vx = b.sx - a.sx,
          vy = b.sy - a.sy;
        const d = Math.hypot(vx, vy) || 1;
        const cos = (vx * dx + vy * dy) / d;
        if (cos < 0.35) continue;
        const score = d / (cos * cos);
        if (score < bestScore) {
          bestScore = score;
          best = n;
        }
      }
      if (best) return best;
      // No neighbour that way: the nearest idea in that direction.
      for (const [n, b] of bodies.current) {
        if (n === id) continue;
        const vx = b.sx - a.sx,
          vy = b.sy - a.sy;
        const d = Math.hypot(vx, vy) || 1;
        const cos = (vx * dx + vy * dy) / d;
        if (cos < 0.6) continue;
        const score = d / (cos * cos);
        if (score < bestScore) {
          bestScore = score;
          best = n;
        }
      }
      return best;
    },
    flare: (id, k) => void flashes.current.set(id, { at: performance.now(), k }),
    isPinned: (id) => bodies.current.get(id)?.pinned ?? false,
    setPinned: (id, pinned) => {
      const b = bodies.current.get(id);
      if (b) b.pinned = pinned;
      alpha.current = Math.max(alpha.current, 0.3);
    },
    unpinAll: () => {
      for (const b of bodies.current.values()) b.pinned = false;
      alpha.current = Math.max(alpha.current, 0.5);
    },
  }));

  // A selection made anywhere keeps the idea in view.
  useEffect(() => {
    if (!selectedId) return;
    const id = requestAnimationFrame(() => ensureVisible(selectedId));
    return () => cancelAnimationFrame(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedId, props.rightInset]);

  // ------------------------------------------------------------ size

  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const ro = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      size.current = { w: Math.round(width), h: Math.round(height) };
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // ------------------------------------------------------------ physics

  const physics = () => {
    const p = P.current;
    const list = [...bodies.current.values()];
    if (p.layout !== "constellation") {
      // Ease to the layout's target; while you drag an idea its neighbours lean toward it.
      const d = dragged.current ? bodies.current.get(dragged.current) : null;
      const dt = d ? targetOf(d.c.id) : null;
      const near = d ? p.analysis.neighbors.get(d.c.id) : null;
      for (const b of list) {
        if (b === d) continue;
        const t = targetOf(b.c.id);
        if (!t) continue;
        let tx = t.x,
          ty = t.y;
        if (d && dt && near?.has(b.c.id)) {
          tx += (d.x - dt.x) * 0.18;
          ty += (d.y - dt.y) * 0.18;
        }
        // a spring with a little overshoot, so things feel physical
        b.vx = (b.vx + (tx - b.x) * 0.06) * 0.72;
        b.vy = (b.vy + (ty - b.y) * 0.06) * 0.72;
        b.x += b.vx;
        b.y += b.vy;
      }
      return;
    }
    const a = alpha.current;
    if (a < 0.004) return;
    const sectors = geo.current.radial.sectors;
    const anchor = (s: string) => {
      const sec = sectors.find((x) => x.subject === s) ?? sectors[0];
      const ang = (sec.start + sec.end) / 2;
      return { x: Math.cos(ang) * 0.8, y: Math.sin(ang) * 0.8 };
    };
    const fx = new Map<Body, Pt>(list.map((b) => [b, { x: 0, y: 0 }]));
    for (let i = 0; i < list.length; i++) {
      for (let j = i + 1; j < list.length; j++) {
        const A = list[i],
          B = list[j];
        let dx = B.x - A.x,
          dy = B.y - A.y;
        let d2 = dx * dx + dy * dy;
        if (d2 < 1e-6) {
          dx = (Math.random() - 0.5) * 0.01;
          dy = (Math.random() - 0.5) * 0.01;
          d2 = 1e-4;
        }
        const d = Math.sqrt(d2);
        let f = Math.min(0.04, 0.00042 / d2);
        if (d < 0.1) f += (0.1 - d) * 0.35; // collision
        const ux = dx / d,
          uy = dy / d;
        fx.get(A)!.x -= ux * f;
        fx.get(A)!.y -= uy * f;
        fx.get(B)!.x += ux * f;
        fx.get(B)!.y += uy * f;
      }
    }
    for (const e of p.graph.edges) {
      const A = bodies.current.get(e.source),
        B = bodies.current.get(e.target);
      if (!A || !B) continue;
      const prereq = e.edge_type === "PREREQUISITE_OF" || e.edge_type === "PART_OF";
      const L = prereq ? 0.2 : 0.34;
      const K = prereq ? 0.05 : 0.015;
      const dx = B.x - A.x,
        dy = B.y - A.y;
      const d = Math.hypot(dx, dy) || 1e-3;
      const f = (d - L) * K;
      fx.get(A)!.x += (dx / d) * f;
      fx.get(A)!.y += (dy / d) * f;
      fx.get(B)!.x -= (dx / d) * f;
      fx.get(B)!.y -= (dy / d) * f;
    }
    for (const b of list) {
      const an = anchor(b.c.subject);
      const F = fx.get(b)!;
      F.x += (an.x - b.x) * 0.028;
      F.y += (an.y - b.y) * 0.028;
      if (b.pinned || b.c.id === dragged.current) {
        b.vx = b.vy = 0;
        continue;
      }
      b.vx = (b.vx + F.x * a) * 0.8;
      b.vy = (b.vy + F.y * a) * 0.8;
      b.x += b.vx;
      b.y += b.vy;
    }
    alpha.current = dragged.current ? Math.max(a, 0.35) : a * 0.988;
  };

  // ------------------------------------------------------------ frame

  useEffect(() => {
    let raf = 0;
    let frameNo = 0;
    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      frameNo++;
      const canvas = canvasRef.current;
      const { w, h } = size.current;
      if (!canvas || w === 0 || bodies.current.size === 0) return;
      // Covered from the start, it still draws itself in once.
      if (P.current.still && frameNo > 120) return;
      const p = P.current;
      const pl = pal.current ?? (pal.current = readPalette());
      const night = pl.night;

      // Size the backing store.
      const dpr = window.devicePixelRatio || 1;
      if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
        canvas.width = Math.round(w * dpr);
        canvas.height = Math.round(h * dpr);
        canvas.style.width = `${w}px`;
        canvas.style.height = `${h}px`;
      }
      const ctx = canvas.getContext("2d")!;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);

      // View and camera.
      const u = usable();
      if (!view.current.ready) {
        view.current = { ox: u.ox, oy: u.oy, ready: true };
        fit(true);
      }
      view.current.ox = lerp(view.current.ox, u.ox, 0.12);
      view.current.oy = lerp(view.current.oy, u.oy, 0.12);
      if (autoFit.current) {
        const t = fitTarget();
        camT.current = t;
        kRef.current = t.k;
      }
      const ease = reduce ? 1 : 0.14;
      cam.current.x = lerp(cam.current.x, camT.current.x, ease);
      cam.current.y = lerp(cam.current.y, camT.current.y, ease);
      cam.current.k = Math.exp(lerp(Math.log(cam.current.k), Math.log(camT.current.k), ease));
      const k = cam.current.k;
      const zs = clamp(Math.sqrt(k / kRef.current), 0.75, 2.1);

      // Layout weights ease, so guides cross-fade with the morph.
      for (const L of ["radiant", "constellation", "ladder"] as const)
        weights.current[L] = lerp(weights.current[L], p.layout === L ? 1 : 0, 0.08);
      const W = weights.current;

      physics();

      const t = (now - igniteStart.current) / IGNITE_MS;
      const maxDepth = geo.current.radial.maxDepth;
      const ignition = (b: Body) => (reduce ? 1 : smooth((t - (b.depth / maxDepth) * 0.55) / 0.45));
      const secs = now / 1000;

      // ---- what is being looked at, and what each lens asks
      const look = hoverRef.current ?? p.selectedId;
      const near = new Set<string>();
      if (look) {
        near.add(look);
        for (const n of p.analysis.neighbors.get(look) ?? []) near.add(n);
      }
      const traceOn = p.trace && !!p.selectedId;
      const up = traceOn ? walk(p.analysis, p.selectedId!, "up") : null;
      const down = traceOn ? walk(p.analysis, p.selectedId!, "down") : null;
      const blocked = new Set(p.shadows.flatMap((s) => s.blocked));
      const roots = new Set(p.shadows.map((s) => s.rootId));
      const routeSet = new Set(p.route ?? []);
      const pathSet = new Set(p.path?.highlighted_node_ids ?? []);
      if (p.path) pathSet.add(p.path.target_id);
      const simT = p.sim ? now - simStart.current : 0;
      const simReached = (id: string) => {
        if (!p.sim) return false;
        if (id === p.sim.id) return true;
        const hop = p.sim.ripple.get(id);
        return hop !== undefined && simT > hop * WAVE_MS;
      };
      const newlyReady = new Set(p.sim?.newlyReady ?? []);

      const targetFade = (id: string, c: ConceptNode) => {
        let f = 1;
        if (p.lens === "frontier")
          f *= p.analysis.frontier.has(id) ? 1 : p.analysis.nearlyReady.has(id) ? 0.55 : c.mastery >= LIT ? 0.42 : 0.2;
        else if (p.lens === "review") f *= c.due_for_review ? 1 : 0.24;
        else if (p.lens === "shadows") f *= roots.has(id) || blocked.has(id) ? 1 : 0.22;
        if (p.matches) f *= p.matches.has(id) ? 1 : 0.16;
        if (p.route) f *= routeSet.has(id) ? 1 : 0.2;
        else if (p.path) f *= pathSet.has(id) ? 1 : 0.3;
        if (p.sim) f *= id === p.sim.id || p.sim.ripple.has(id) ? 1 : 0.26;
        if (traceOn) f *= id === p.selectedId || up!.has(id) || down!.has(id) ? 1 : 0.16;
        else if (look) f *= near.has(id) ? 1 : 0.4;
        if (hoverRef.current && near.has(id)) f = Math.max(f, 0.85);
        return f;
      };
      const masteryOf = (b: Body) => {
        const m = b.m * ignition(b);
        return p.sim && b.c.id === p.sim.id ? lerp(m, 0.92, smooth(simT / 600)) : m;
      };

      // ---- screen positions
      const all = [...bodies.current.values()];
      for (const b of all) {
        const s = toScreen(b.x, b.y);
        b.sx = s.x;
        b.sy = s.y;
        b.f = lerp(b.f, targetFade(b.c.id, b.c), 0.14);
        b.m = lerp(b.m, p.masteries?.get(b.c.id) ?? b.c.mastery, reduce ? 1 : 0.12);
        b.core = (2.6 + 3.4 * b.c.importance) * zs;
        b.r = Math.max(b.core + 8, 12);
      }
      const origin = toScreen(0, 0);

      // ---- 0. stars, with a little parallax as you move
      if (night) {
        for (const st of stars) {
          const x = (((st.x * w - cam.current.x * k * st.z) % w) + w) % w;
          const y = (((st.y * h - cam.current.y * k * st.z) % h) + h) % h;
          const tw = reduce ? 1 : 0.65 + 0.35 * Math.sin(secs * st.s + st.p);
          ctx.fillStyle = rgba(pl.textSoft, st.a * tw * Math.min(1, t * 1.4 + 0.2));
          ctx.beginPath();
          ctx.arc(x, y, st.r, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      // ---- 1. the source (Radiant): foundations sit in the light
      if (W.radiant > 0.01) {
        const R = k;
        const src = ctx.createRadialGradient(origin.x, origin.y, 0, origin.x, origin.y, R * 1.15);
        const warm = temperature(pl, 0.75);
        const breathe = reduce ? 1 : 1 + 0.06 * Math.sin(secs * 0.8);
        src.addColorStop(0, rgba(warm, (night ? 0.16 * Math.min(1, t * 2) : 0.09) * W.radiant * breathe));
        src.addColorStop(0.4, rgba(warm, (night ? 0.05 : 0.025) * W.radiant));
        src.addColorStop(1, rgba(warm, 0));
        ctx.fillStyle = src;
        ctx.fillRect(0, 0, w, h);

        ctx.save();
        ctx.setLineDash([1, 6]);
        ctx.lineWidth = 1;
        ctx.strokeStyle = rgba(pl.textSoft, (night ? 0.13 : 0.2) * W.radiant);
        for (let d = 0; d <= maxDepth; d++) {
          ctx.beginPath();
          const ry = geo.current.radial.radii[d] * R;
          ctx.ellipse(origin.x, origin.y, ry * stretch(), ry, 0, 0, Math.PI * 2);
          ctx.stroke();
        }
        ctx.restore();
        const rh = ringHover.current;
        if (rh && rh.depth <= maxDepth) {
          // the hovered ring, lit within its subject's sector (or all round)
          const sec = rh.subject ? geo.current.radial.sectors.find((q) => q.subject === rh.subject) : null;
          ctx.save();
          ctx.lineWidth = 2;
          ctx.lineCap = "round";
          ctx.strokeStyle = rgba(temperature(pl, 0.7), (night ? 0.55 : 0.7) * W.radiant);
          ctx.shadowColor = rgba(temperature(pl, 0.7), 0.6);
          ctx.shadowBlur = night ? 10 : 0;
          ctx.beginPath();
          const ry = geo.current.radial.radii[rh.depth] * R;
          ctx.ellipse(origin.x, origin.y, ry * stretch(), ry, 0, sec ? sec.start : 0, sec ? sec.end : Math.PI * 2);
          ctx.stroke();
          ctx.restore();
        }
      }

      // ---- guides per layout: dial labels, ladder columns, cluster names
      const guideBoxes: { x0: number; y0: number; x1: number; y1: number }[] = [];
      ctx.save();
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      if (W.radiant > 0.05) {
        ctx.font = `italic 400 ${16}px ${SERIF}`;
        ctx.fillStyle = rgba(pl.textSoft, (night ? 0.62 : 0.95) * W.radiant);
        for (const s of geo.current.radial.sectors) {
          if (!all.some((b) => b.c.subject === s.subject)) continue;
          const a = (s.start + s.end) / 2;
          const sx = origin.x + Math.cos(a) * (k * stretch() + 46);
          const sy = origin.y + Math.sin(a) * (k + 46);
          // Near the edge of a phone the name slides in to stay whole; once its
          // spot is well off the screen (zoomed in), it goes with it.
          const half = ctx.measureText(s.label).width / 2 + 8;
          const w = size.current.w;
          const inside = w <= PHONE_W && sx > -half && sx < w + half;
          ctx.fillText(s.label, inside ? clamp(sx, half, w - half) : sx, sy);
          const tw = ctx.measureText(s.label).width;
          if (p.layout === "radiant") guideBoxes.push({ x0: sx - tw / 2 - 4, y0: sy - 10, x1: sx + tw / 2 + 4, y1: sy + 10 });
        }
      }
      if (W.ladder > 0.05) {
        const lw = geo.current.ladder.width;
        let top = Infinity;
        for (const b of all) top = Math.min(top, b.sy);
        ctx.font = `600 10.5px ${UI_FONT}`;
        for (let d = 0; d <= maxDepth; d++) {
          const x = toScreen(-lw / 2 + (lw * d) / maxDepth, 0).x;
          ctx.strokeStyle = rgba(pl.textSoft, (night ? 0.08 : 0.12) * W.ladder);
          ctx.setLineDash([1, 6]);
          ctx.beginPath();
          ctx.moveTo(x, top - 18);
          ctx.lineTo(x, h);
          ctx.stroke();
          ctx.setLineDash([]);
          ctx.fillStyle = rgba(pl.textSoft, 0.7 * W.ladder);
          // Short headers when the columns are close; skip any that would collide.
          const colGap = (lw / maxDepth) * k;
          const long = d === 0 ? "FOUNDATIONS" : `STEP ${d}`;
          const label = ctx.measureText(long).width + 12 < colGap ? long : d === 0 ? "BASE" : String(d);
          const tw = ctx.measureText(label).width;
          const hb = { x0: x - tw / 2 - 4, y0: top - 42, x1: x + tw / 2 + 4, y1: top - 26 };
          const clashes = [...guideBoxes, ...obstacles.current].some(
            (q) => hb.x0 < q.x1 && hb.x1 > q.x0 && hb.y0 < q.y1 && hb.y1 > q.y0
          );
          if (clashes || hb.y0 < 4) continue;
          ctx.fillText(label, x, top - 34);
          if (W.ladder > 0.5) guideBoxes.push(hb);
        }
      }
      if (W.constellation > 0.05) {
        ctx.font = `italic 400 ${17}px ${SERIF}`;
        let gx = 0,
          gy = 0;
        for (const b of all) {
          gx += b.sx;
          gy += b.sy;
        }
        gx /= all.length;
        gy /= all.length;
        const present = SUBJECT_ORDER.filter((s) => all.some((b) => b.c.subject === s));
        for (const s of present) {
          const mem = all.filter((b) => b.c.subject === s);
          let cx = 0,
            cy = 0;
          for (const b of mem) {
            cx += b.sx;
            cy += b.sy;
          }
          cx /= mem.length;
          cy /= mem.length;
          // Name each cluster just outside it, on the side facing away from the others.
          let dx = cx - gx,
            dy = cy - gy;
          const dl = Math.hypot(dx, dy);
          if (present.length < 2 || dl < 1) {
            dx = 0;
            dy = -1;
          } else {
            dx /= dl;
            dy /= dl;
          }
          let reach = 0;
          for (const b of mem) reach = Math.max(reach, (b.sx - cx) * dx + (b.sy - cy) * dy);
          ctx.fillStyle = rgba(pl.textSoft, (night ? 0.6 : 0.95) * W.constellation);
          const lx = cx + dx * (reach + 44),
            ly = cy + dy * (reach + 38);
          ctx.fillText(subjectLabel(s), lx, ly);
          if (W.constellation > 0.5) {
            const tw = ctx.measureText(subjectLabel(s)).width;
            guideBoxes.push({ x0: lx - tw / 2 - 4, y0: ly - 11, x1: lx + tw / 2 + 4, y1: ly + 11 });
          }
        }
      }
      ctx.restore();

      // ---- edge geometry
      const lw = W.ladder;
      const edgeCurve = (a: Body, b: Body, prereq: boolean): Cubic => {
        const A = { x: a.sx, y: a.sy },
          B = { x: b.sx, y: b.sy };
        if (prereq) {
          const s1 = { x: lerp(A.x, B.x, 1 / 3), y: lerp(A.y, B.y, 1 / 3) };
          const s2 = { x: lerp(A.x, B.x, 2 / 3), y: lerp(A.y, B.y, 2 / 3) };
          const dx = (B.x - A.x) * 0.5;
          const l1 = { x: A.x + dx, y: A.y };
          const l2 = { x: B.x - dx, y: B.y };
          return [A, { x: lerp(s1.x, l1.x, lw), y: lerp(s1.y, l1.y, lw) }, { x: lerp(s2.x, l2.x, lw), y: lerp(s2.y, l2.y, lw) }, B];
        }
        // Relations other than prerequisites bow: through the source in Radiant, sideways otherwise.
        const mx = (A.x + B.x) / 2,
          my = (A.y + B.y) / 2;
        const len = Math.hypot(B.x - A.x, B.y - A.y) || 1;
        const qr = { x: origin.x + (mx - origin.x) * 0.3, y: origin.y + (my - origin.y) * 0.3 };
        const qp = { x: mx + (-(B.y - A.y) / len) * len * 0.22, y: my + ((B.x - A.x) / len) * len * 0.22 };
        const q = { x: lerp(qp.x, qr.x, W.radiant), y: lerp(qp.y, qr.y, W.radiant) };
        return [A, { x: A.x + (2 / 3) * (q.x - A.x), y: A.y + (2 / 3) * (q.y - A.y) }, { x: B.x + (2 / 3) * (q.x - B.x), y: B.y + (2 / 3) * (q.y - B.y) }, B];
      };
      const curves: { key: string; c: Cubic; text: string }[] = [];

      // ---- 2. shadows: a misconception throws violet onto what it blocks
      ctx.save();
      ctx.lineCap = "round";
      for (const s of p.shadows) {
        const root = bodies.current.get(s.rootId);
        if (!root) continue;
        const on = p.lens === "shadows" || (look !== null && (s.rootId === look || s.blocked.includes(look)));
        for (const id of s.blocked) {
          const b = bodies.current.get(id);
          if (!b) continue;
          const g = ctx.createLinearGradient(root.sx, root.sy, b.sx, b.sy);
          g.addColorStop(0, rgba(pl.shadow, on ? 0.6 : night ? 0.18 : 0.14));
          g.addColorStop(1, rgba(pl.shadow, on ? 0.14 : 0.02));
          ctx.strokeStyle = g;
          ctx.lineWidth = on ? 2.2 : 1.1;
          ctx.setLineDash(on ? [6, 7] : [2, 5]);
          ctx.lineDashOffset = reduce ? 0 : -secs * 18;
          ctx.beginPath();
          ctx.moveTo(root.sx, root.sy);
          ctx.lineTo(b.sx, b.sy);
          ctx.stroke();
          if (on) {
            const pool = ctx.createRadialGradient(b.sx, b.sy, 0, b.sx, b.sy, 20 * zs);
            pool.addColorStop(0, rgba(pl.shadow, night ? 0.32 : 0.18));
            pool.addColorStop(1, rgba(pl.shadow, 0));
            ctx.fillStyle = pool;
            ctx.beginPath();
            ctx.arc(b.sx, b.sy, 20 * zs, 0, Math.PI * 2);
            ctx.fill();
          }
        }
      }
      // One that has just been cleared drains away, from its idea outwards.
      const lifting = p.lift && !reduce && now - liftStart.current < liftLength(p.lift) ? p.lift : null;
      const liftMs = Math.max(0, now - liftStart.current);
      if (lifting) {
        const root = bodies.current.get(lifting.rootId);
        for (const [id, hop] of lifting.reach) {
          const b = bodies.current.get(id);
          const left = shadowLeft(hop, liftMs);
          if (!root || !b || left === 0) continue;
          const from = { x: lerp(b.sx, root.sx, left), y: lerp(b.sy, root.sy, left) };
          ctx.strokeStyle = rgba(pl.shadow, 0.5 * left);
          ctx.lineWidth = 2.2;
          ctx.setLineDash([6, 7]);
          ctx.lineDashOffset = -secs * 30;
          ctx.beginPath();
          ctx.moveTo(from.x, from.y);
          ctx.lineTo(b.sx, b.sy);
          ctx.stroke();
          const pool = ctx.createRadialGradient(b.sx, b.sy, 0, b.sx, b.sy, 22 * zs);
          pool.addColorStop(0, rgba(pl.shadow, (night ? 0.42 : 0.26) * left));
          pool.addColorStop(1, rgba(pl.shadow, 0));
          ctx.fillStyle = pool;
          ctx.beginPath();
          ctx.arc(b.sx, b.sy, 22 * zs, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.restore();

      // ---- 3. edges, and the light that travels along them
      const inChain = (a: string, b: string) =>
        traceOn &&
        ((a === p.selectedId || up!.has(a)) && (b === p.selectedId || up!.has(b))
          ? "up"
          : (a === p.selectedId || down!.has(a)) && (b === p.selectedId || down!.has(b))
            ? "down"
            : null);
      const photons: { x: number; y: number; m: number; a: number; big: boolean }[] = [];
      for (const e of p.graph.edges) {
        const a = bodies.current.get(e.source);
        const b = bodies.current.get(e.target);
        if (!a || !b) continue;
        const prereq = e.edge_type === "PREREQUISITE_OF" || e.edge_type === "PART_OF";
        const c = edgeCurve(a, b, prereq);
        const an = a.c.name,
          bn = b.c.name;
        curves.push({ key: e.id, c, text: `${an} ${RELATION_WORDS[e.edge_type] ?? "relates to"} ${bn}` });
        const ma = masteryOf(a),
          mb = masteryOf(b);
        const m = Math.min(ma, mb);
        const touches = look !== null && (e.source === look || e.target === look);
        const chain = prereq ? inChain(e.source, e.target) : null;
        const simLit = p.sim && prereq && simReached(e.source) && simReached(e.target);
        const faded = touches || chain || simLit ? 1 : Math.min(a.f, b.f);
        ctx.save();
        if (prereq) {
          const g = ctx.createLinearGradient(a.sx, a.sy, b.sx, b.sy);
          const boost = touches || chain ? 0.32 : simLit ? 0.4 : 0;
          g.addColorStop(0, rgba(temperature(pl, ma), (0.14 + 0.5 * m + boost) * faded));
          g.addColorStop(1, rgba(temperature(pl, mb), (0.08 + 0.36 * m + boost) * faded));
          ctx.strokeStyle = g;
          ctx.lineWidth = ((touches || chain ? 1.6 : 0.9) + 1.1 * m) * Math.min(zs, 1.4);
          strokeCubic(ctx, c);
          // Photons: light leaves a foundation and travels to what it opens,
          // more of it, and faster, the better the foundation is understood.
          if (!reduce && faded > 0.3) {
            const src = Math.max(ma, simLit ? 0.9 : 0);
            const count = src < 0.2 ? 0 : 1 + Math.round(src * 2) + (chain || simLit ? 1 : 0);
            const speed = 0.12 + 0.22 * src + (chain ? 0.15 : 0);
            for (let i = 0; i < count; i++) {
              const ph = (secs * speed + i / count + (e.id.length % 7) * 0.13) % 1;
              const pt = bez(c, ph);
              photons.push({ ...pt, m: src, a: faded * Math.sin(ph * Math.PI), big: !!(chain || simLit) });
            }
          }
        } else {
          ctx.setLineDash([2, 5]);
          ctx.strokeStyle = rgba(pl.textSoft, (night ? 0.24 : 0.3) * faded + (touches ? 0.35 : 0));
          ctx.lineWidth = 1;
          strokeCubic(ctx, c);
        }
        ctx.restore();
      }
      // Close in meaning, not yet linked: a moving dashed line from the selected idea.
      if (p.selectedId && p.similar && p.similar.length) {
        const from = bodies.current.get(p.selectedId);
        if (from) {
          ctx.save();
          ctx.lineCap = "round";
          ctx.setLineDash([3, 7]);
          ctx.lineDashOffset = reduce ? 0 : -secs * 14;
          ctx.lineWidth = 1.6 * Math.min(zs, 1.4);
          ctx.strokeStyle = rgba(temperature(pl, 0.9), night ? 0.8 : 0.9);
          if (night) {
            ctx.shadowColor = rgba(temperature(pl, 0.8), 0.7);
            ctx.shadowBlur = 8;
          }
          for (const id of p.similar) {
            const to = bodies.current.get(id);
            if (!to) continue;
            strokeCubic(ctx, edgeCurve(from, to, false));
          }
          ctx.restore();
        }
      }
      if (photons.length) {
        ctx.save();
        ctx.globalCompositeOperation = night ? "lighter" : "source-over";
        for (const ph of photons) {
          const col = temperature(pl, Math.max(0.55, ph.m));
          const r = (ph.big ? 2.4 : 1.6) * Math.min(zs, 1.5);
          if (night) {
            const g = ctx.createRadialGradient(ph.x, ph.y, 0, ph.x, ph.y, r * 3.5);
            g.addColorStop(0, rgba(col, 0.75 * ph.a));
            g.addColorStop(1, rgba(col, 0));
            ctx.fillStyle = g;
            ctx.beginPath();
            ctx.arc(ph.x, ph.y, r * 3.5, 0, Math.PI * 2);
            ctx.fill();
          } else {
            ctx.fillStyle = rgba(col, 0.7 * ph.a);
            ctx.beginPath();
            ctx.arc(ph.x, ph.y, r * 0.8, 0, Math.PI * 2);
            ctx.fill();
          }
        }
        ctx.restore();
      }

      // ---- 4. a learning path or a plotted route: a beam of light
      const beam = (ids: string[], strong: boolean) => {
        ctx.save();
        ctx.lineCap = "round";
        ctx.strokeStyle = rgba(temperature(pl, 0.92), night ? 0.9 : 0.85);
        ctx.shadowColor = rgba(temperature(pl, 0.8), 0.9);
        ctx.shadowBlur = night ? 14 : 0;
        ctx.lineWidth = strong ? 2.8 : 2.4;
        ctx.setLineDash(strong ? [10, 8] : []);
        ctx.lineDashOffset = reduce ? 0 : -secs * 40;
        for (let i = 0; i + 1 < ids.length; i++) {
          const a = bodies.current.get(ids[i]),
            b = bodies.current.get(ids[i + 1]);
          if (!a || !b) continue;
          ctx.beginPath();
          ctx.moveTo(a.sx, a.sy);
          ctx.lineTo(b.sx, b.sy);
          ctx.stroke();
        }
        ctx.restore();
      };
      if (p.path && !p.route) {
        ctx.save();
        for (const [s, tId] of p.path.highlighted_edges) beam([s, tId], false);
        ctx.restore();
      }
      if (p.route && p.route.length > 1) beam(p.route, true);

      // ---- 5. ideas: glow, then core, then their marks
      ctx.save();
      ctx.globalCompositeOperation = night ? "lighter" : "source-over";
      for (const b of all) {
        const m = masteryOf(b);
        const col = temperature(pl, m);
        const glowR = (night ? 9 + 25 * m : 8 + 16 * m) * (0.6 + 0.4 * b.c.importance) * zs;
        const fl = flashes.current.get(b.c.id);
        const local = fl ? (now - fl.at) / FLASH_MS : -1;
        let flash = fl && local >= 0 && local < 1 ? (1 - local) * fl.k : 0;
        if (fl && local >= 1) flashes.current.delete(b.c.id);
        if (p.sim && b.c.id !== p.sim.id) {
          // the ripple of a what-if passes through each idea once
          const hop = p.sim.ripple.get(b.c.id);
          if (hop !== undefined) {
            const local = (simT - hop * WAVE_MS) / FLASH_MS;
            if (local > 0 && local < 1) flash = Math.max(flash, (1 - local) * 0.8);
          }
        } else if (p.sim && b.c.id === p.sim.id && simT < FLASH_MS) flash = Math.max(flash, 1 - simT / FLASH_MS);
        const rr = glowR * (1 + Math.max(0, flash) * 1.4);
        const g = ctx.createRadialGradient(b.sx, b.sy, 0, b.sx, b.sy, rr);
        g.addColorStop(0, rgba(col, (night ? 0.5 : 0.2) * m * m * b.f + Math.max(0, flash) * 0.55));
        g.addColorStop(1, rgba(col, 0));
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(b.sx, b.sy, rr, 0, Math.PI * 2);
        ctx.fill();
        if (flash > 0) {
          ctx.strokeStyle = rgba(col, flash * 0.8);
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.arc(b.sx, b.sy, 8 + (1 - flash) * 46 * zs, 0, Math.PI * 2);
          ctx.stroke();
        }
      }
      ctx.restore();

      const ring = (b: Body, r: number, color: string, width: number, dash?: number[], rot = 0) => {
        ctx.save();
        ctx.strokeStyle = color;
        ctx.lineWidth = width;
        if (dash) ctx.setLineDash(dash);
        ctx.beginPath();
        ctx.arc(b.sx, b.sy, r, rot, rot + Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      };

      for (const b of all) {
        const id = b.c.id;
        const m = masteryOf(b);
        const fade = b.f;
        const core = b.core + (night ? 0 : 0.6 * m);
        const col = temperature(pl, m);
        if (night) {
          ctx.fillStyle = rgba(col, (0.4 + 0.6 * Math.max(m, 0.2)) * Math.max(fade, 0.3));
          ctx.beginPath();
          ctx.arc(b.sx, b.sy, core, 0, Math.PI * 2);
          ctx.fill();
          if (m < 0.3) {
            ctx.strokeStyle = rgba(pl.textSoft, 0.28 * fade);
            ctx.lineWidth = 1;
            ctx.stroke();
          } else if (m > 0.6) {
            ctx.fillStyle = rgba(pl.text, 0.85 * (m - 0.6) * 2.5 * fade);
            ctx.beginPath();
            ctx.arc(b.sx, b.sy, core * 0.45, 0, Math.PI * 2);
            ctx.fill();
          }
        } else {
          ctx.beginPath();
          ctx.arc(b.sx, b.sy, core, 0, Math.PI * 2);
          if (m >= 0.3) {
            ctx.fillStyle = rgba(col, (0.35 + 0.65 * m) * Math.max(fade, 0.3));
            ctx.fill();
            ctx.strokeStyle = rgba(pl.bg, 0.9);
            ctx.lineWidth = 1.5;
            ctx.stroke();
          } else {
            ctx.fillStyle = rgba(pl.bg, 1);
            ctx.fill();
            ctx.strokeStyle = rgba(col, 0.75 * Math.max(fade, 0.35));
            ctx.lineWidth = 1.4;
            ctx.stroke();
          }
        }

        const spin = reduce ? 0 : secs * 0.9;
        // Ready to learn: a slowly turning dashed ring, like something warming up.
        if ((p.lens === "frontier" && p.analysis.frontier.has(id)) || (p.sim && newlyReady.has(id) && simReached(id)))
          ring(b, core + 6 * zs, rgba(pl.accent, 0.9 * Math.max(fade, 0.6)), 1.5, [3, 3.5], spin);
        else if (p.lens === "frontier" && p.analysis.nearlyReady.has(id))
          ring(b, core + 6 * zs, rgba(pl.accent, 0.4 * fade), 1, [1, 4]);
        // Due for review: it breathes.
        if (p.lens === "review" && b.c.due_for_review) {
          const br = reduce ? 0.5 : 0.5 + 0.5 * Math.sin(secs * 2.4 + b.depth);
          ring(b, core + (5 + br * 6) * zs, rgba(temperature(pl, 0.3), 0.85 - br * 0.5), 1.4);
        }
        if (blocked.has(id)) ring(b, core + 3, rgba(pl.shadow, (look || p.lens === "shadows" ? 0.65 : 0.4) * fade), 1);
        if (roots.has(id)) {
          const flick = reduce ? 1 : 0.8 + 0.2 * Math.sin(secs * 5 + b.depth);
          ring(b, core + 4.5, rgba(pl.shadow, 0.95 * Math.max(fade, 0.5) * flick), 2);
          ring(b, core + 8.5, rgba(pl.shadow, 0.35 * Math.max(fade, 0.5)), 1);
        }
        if (lifting && id === lifting.rootId) {
          const left = shadowLeft(0, liftMs);
          ring(b, core + 4.5 + (1 - left) * 26, rgba(pl.shadow, 0.95 * left), 2);
        }
        if (id === p.routeFrom) {
          const pulse = reduce ? 0.5 : (secs * 1.2) % 1;
          ring(b, core + 8 + pulse * 16, rgba(temperature(pl, 0.92), 1 - pulse), 1.5);
        }
        if (id === p.selectedId) {
          // a reticle: ring plus four ticks turning slowly
          const R = core + (roots.has(id) ? 12 : 9) * Math.min(zs, 1.3);
          ring(b, R, rgba(pl.text, 0.95), 1.25);
          ctx.save();
          ctx.strokeStyle = rgba(pl.text, 0.8);
          ctx.lineWidth = 1.25;
          for (let q = 0; q < 4; q++) {
            const a = spin * 0.5 + (q * Math.PI) / 2;
            ctx.beginPath();
            ctx.moveTo(b.sx + Math.cos(a) * (R + 3), b.sy + Math.sin(a) * (R + 3));
            ctx.lineTo(b.sx + Math.cos(a) * (R + 8), b.sy + Math.sin(a) * (R + 8));
            ctx.stroke();
          }
          ctx.restore();
        } else if (id === hoverRef.current) ring(b, core + 8, rgba(pl.text, 0.6), 1.25);
        if (b.pinned && p.layout === "constellation") {
          ctx.fillStyle = rgba(pl.text, 0.9);
          ctx.beginPath();
          ctx.arc(b.sx + core * 0.9 + 2, b.sy - core * 0.9 - 2, 2, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      // Route steps: numbered stops on the beam.
      if (p.route && p.route.length > 1) {
        ctx.save();
        ctx.font = `700 10px ${UI_FONT}`;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        p.route.forEach((id, i) => {
          const b = bodies.current.get(id);
          if (!b) return;
          const x = b.sx - b.core - 9,
            y = b.sy - b.core - 9;
          ctx.fillStyle = rgba(temperature(pl, 0.92), 1);
          ctx.beginPath();
          ctx.arc(x, y, 8, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = night ? "#2a1806" : "#ffffff";
          ctx.fillText(String(i + 1), x, y + 0.5);
          guideBoxes.push({ x0: x - 9, y0: y - 9, x1: x + 9, y1: y + 9 });
        });
        ctx.restore();
      }

      // ---- 6. labels. Three rules: a label never overlaps another label, an idea,
      //      a guide or a panel; only a handful show at the normal zoom (more as you
      //      zoom in); and each one fades in rather than popping.
      if (frameNo % 12 === 1) refreshObstacles();
      ctx.save();
      const fontPx = Math.round(clamp(12 * Math.sqrt(zs), 11.5, 15));
      ctx.font = `500 ${fontPx}px ${UI_FONT}`;
      const nodeBoxes = all.map((b) => {
        const q = b.core + 3;
        return { id: b.c.id, x0: b.sx - q, y0: b.sy - q, x1: b.sx + q, y1: b.sy + q };
      });
      const taken: { x0: number; y0: number; x1: number; y1: number }[] = [...guideBoxes, ...obstacles.current];
      const hits = (bx: { x0: number; y0: number; x1: number; y1: number }, own: string) =>
        bx.x0 < 6 ||
        bx.y0 < 6 ||
        bx.x1 > w - 6 ||
        bx.y1 > h - 6 ||
        taken.some((q) => bx.x0 < q.x1 && bx.x1 > q.x0 && bx.y0 < q.y1 && bx.y1 > q.y0) ||
        nodeBoxes.some((q) => q.id !== own && bx.x0 < q.x1 && bx.x1 > q.x0 && bx.y0 < q.y1 && bx.y1 > q.y0);
      const rank = (b: Body) => {
        const id = b.c.id;
        if (id === p.selectedId) return 10;
        if (routeSet.has(id) || (p.matches && p.matches.has(id))) return 6;
        if (roots.has(id) || pathSet.has(id) || newlyReady.has(id)) return 5;
        if (hoverRef.current && near.has(id)) return 4.8;
        if (p.lens === "frontier" && p.analysis.frontier.has(id)) return 4.4;
        if (p.lens === "review" && b.c.due_for_review) return 4.4;
        if (traceOn && (up!.get(id) === 1 || down!.get(id) === 1)) return 4.3; // direct links first
        if (traceOn && (up!.has(id) || down!.has(id))) return 4;
        if (!traceOn && near.has(id)) return 4;
        return b.c.importance + b.m * 0.5;
      };
      // How many ordinary labels the sky can hold at this zoom.
      let budget = Math.round(clamp(9 * zs * zs * clamp(k / 200, 1, 1.8), 7, 60));
      if (look || p.route || p.sim || p.matches) budget = Math.round(budget * 0.4); // let the focus speak
      const shown = new Set<string>();
      ctx.lineJoin = "round";
      for (const b of [...all].sort((x, y) => rank(y) - rank(x))) {
        const id = b.c.id;
        const r = rank(b);
        const special = r >= 4;
        if (id === hoverRef.current && id !== p.selectedId) continue; // the hover card names it
        if (!special) {
          if (budget <= 0 || b.f < 0.55) continue;
          // Ideas you added yourself are named from the start.
          if (zs < 1.3 && b.c.importance < 0.7 && b.m < 0.6 && !b.c.learner_added) continue;
        } else if (b.f < 0.25 && id !== p.selectedId) continue;
        const tw = ctx.measureText(b.c.name).width;
        const off = b.core + 6 + (roots.has(id) ? 5 : 0);
        // Preferred side: outward from the source (rightward on the ladder), then the others.
        let ux = b.sx - origin.x,
          uy = b.sy - origin.y;
        const ul = Math.hypot(ux, uy) || 1;
        ux /= ul;
        uy /= ul;
        if (W.ladder > 0.5) {
          ux = 1;
          uy = 0;
        }
        const dirs: [number, number][] = [
          [ux, uy],
          [1, 0],
          [-1, 0],
          [0, -1],
          [0, 1],
          [0.75, -0.66],
          [-0.75, -0.66],
          [0.75, 0.66],
          [-0.75, 0.66],
        ];
        type Spot = { tx: number; ty: number; align: CanvasTextAlign; box: { x0: number; y0: number; x1: number; y1: number } };
        let placed: Spot | null = null;
        let first: Spot | null = null;
        for (const [dx, dy] of dirs) {
          const align: CanvasTextAlign = dx > 0.3 ? "left" : dx < -0.3 ? "right" : "center";
          const tx = b.sx + dx * off;
          const ty = b.sy + dy * off + (dy > 0.3 ? 6 : dy < -0.3 ? -6 : 0);
          const x0 = align === "left" ? tx : align === "right" ? tx - tw : tx - tw / 2;
          const box = { x0: x0 - 6, y0: ty - fontPx * 0.85, x1: x0 + tw + 6, y1: ty + fontPx * 0.85 };
          const cand = { tx, ty, align, box };
          first ??= cand;
          if (!hits(box, id)) {
            placed = cand;
            break;
          }
        }
        // The selected idea is always named; everything else waits for space.
        if (!placed && id === p.selectedId) placed = first;
        if (!placed) continue;
        taken.push(placed.box);
        shown.add(id);
        if (!special) budget--;
        const la = Math.min(1, (labelAlpha.current.get(id) ?? 0) + 0.09);
        labelAlpha.current.set(id, la);
        const emphasis = id === p.selectedId;
        const m = b.m;
        const base = emphasis ? 1 : special ? 0.92 : night ? 0.5 + 0.35 * m : 0.65 + 0.3 * m;
        const al = base * (emphasis ? 1 : b.f) * la * Math.min(1, t * 1.5 + 0.3);
        ctx.textAlign = placed.align;
        ctx.textBaseline = "middle";
        // A halo of sky behind the text keeps it clean over lines and light.
        ctx.strokeStyle = rgba(pl.bg, 0.94 * al);
        ctx.lineWidth = 4.5;
        ctx.strokeText(b.c.name, placed.tx, placed.ty);
        ctx.fillStyle = rgba(emphasis || (special && m >= 0.45) || (m >= 0.65 && night) ? pl.text : pl.textSoft, al);
        ctx.fillText(b.c.name, placed.tx, placed.ty);
      }
      for (const id of labelAlpha.current.keys()) if (!shown.has(id)) labelAlpha.current.delete(id);
      ctx.restore();

      curvesRef.current = curves;

      // ---- hover card follows its idea as things move
      const hc = hoverCardRef.current;
      if (hc && hoverRef.current) {
        const b = bodies.current.get(hoverRef.current);
        if (b) hc.style.transform = `translate(${b.sx}px, ${b.sy - b.r - 6}px) translate(-50%, -100%)`;
      }

      // ---- minimap, every other frame
      if (frameNo % 2 === 0) drawMini(pl, u);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const curvesRef = useRef<{ key: string; c: Cubic; text: string }[]>([]);
  const labelAlpha = useRef(new Map<string, number>());
  const obstacles = useRef<{ x0: number; y0: number; x1: number; y1: number }[]>([]);
  // Panels floating over the map (headline, tools, cards, inspector): labels stay out from under them.
  const refreshObstacles = () => {
    const host = wrapRef.current?.parentElement;
    const cv = canvasRef.current;
    if (!host || !cv) return;
    const cr = cv.getBoundingClientRect();
    const sel =
      ".map-head > *, .map-tools > *, .map-dock > *, .map-banners > *, .sky-mini, .inspector, .ctx-menu, .map-help";
    obstacles.current = [...host.querySelectorAll(sel)]
      .map((el) => {
        const r = el.getBoundingClientRect();
        return { x0: r.left - cr.left - 6, y0: r.top - cr.top - 6, x1: r.right - cr.left + 6, y1: r.bottom - cr.top + 6 };
      })
      .filter((r) => r.x1 - r.x0 > 12 && r.y1 - r.y0 > 12);
  };
  const miniGeo = useRef({ x0: 0, y0: 0, s: 1, ox: 0, oy: 0 });

  const drawMini = (pl: Palette, u: ReturnType<typeof usable>) => {
    const c = miniRef.current;
    if (!c) return;
    // Only once you've moved in: until then it repeats the map beside it.
    const zoomed = !autoFit.current && cam.current.k > kRef.current * 1.12;
    c.classList.toggle("is-on", zoomed);
    if (!zoomed) return;
    const MW = 176,
      MH = 116;
    const dpr = window.devicePixelRatio || 1;
    if (c.width !== MW * dpr) {
      c.width = MW * dpr;
      c.height = MH * dpr;
    }
    const ctx = c.getContext("2d")!;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, MW, MH);
    let x0 = Infinity,
      y0 = Infinity,
      x1 = -Infinity,
      y1 = -Infinity;
    for (const b of bodies.current.values()) {
      x0 = Math.min(x0, b.x);
      x1 = Math.max(x1, b.x);
      y0 = Math.min(y0, b.y);
      y1 = Math.max(y1, b.y);
    }
    const pad = 0.15;
    x0 -= pad;
    y0 -= pad;
    x1 += pad;
    y1 += pad;
    const s = Math.min(MW / (x1 - x0), MH / (y1 - y0));
    const ox = (MW - (x1 - x0) * s) / 2,
      oy = (MH - (y1 - y0) * s) / 2;
    miniGeo.current = { x0, y0, s, ox, oy };
    const mx = (x: number) => ox + (x - x0) * s;
    const my = (y: number) => oy + (y - y0) * s;
    ctx.strokeStyle = rgba(pl.textSoft, 0.15);
    ctx.lineWidth = 0.6;
    for (const e of P.current.graph.edges) {
      const a = bodies.current.get(e.source),
        b = bodies.current.get(e.target);
      if (!a || !b) continue;
      ctx.beginPath();
      ctx.moveTo(mx(a.x), my(a.y));
      ctx.lineTo(mx(b.x), my(b.y));
      ctx.stroke();
    }
    for (const b of bodies.current.values()) {
      ctx.fillStyle = rgba(temperature(pl, b.m), 0.35 + 0.65 * b.f);
      ctx.beginPath();
      ctx.arc(mx(b.x), my(b.y), b.c.id === P.current.selectedId ? 3.2 : 1.8, 0, Math.PI * 2);
      ctx.fill();
    }
    // the part of the map you can see
    const tl = toWorld(u.x0, u.y0),
      br = toWorld(u.x1, u.y1);
    ctx.strokeStyle = rgba(pl.accent, 0.9);
    ctx.fillStyle = rgba(pl.accent, 0.07);
    ctx.lineWidth = 1;
    const rx = mx(tl.x),
      ry = my(tl.y),
      rw = (br.x - tl.x) * s,
      rh = (br.y - tl.y) * s;
    ctx.fillRect(rx, ry, rw, rh);
    ctx.strokeRect(rx + 0.5, ry + 0.5, rw, rh);
  };

  // ------------------------------------------------------------ input

  const local = (e: { clientX: number; clientY: number }) => {
    const r = canvasRef.current!.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };

  /** The idea at a point; `slack` pixels past its edge still count (a fingertip). */
  const hitNode = (x: number, y: number, slack = 0) => {
    let best: string | null = null;
    let bestD = Infinity;
    for (const b of bodies.current.values()) {
      const d = Math.hypot(b.sx - x, b.sy - y);
      if (d < b.r + slack && d < bestD) {
        best = b.c.id;
        bestD = d;
      }
    }
    return best;
  };

  const hitEdge = (x: number, y: number) => {
    let best: { text: string } | null = null;
    let bestD = 6;
    for (const cv of curvesRef.current) {
      for (let i = 1; i < 16; i++) {
        const q = bez(cv.c, i / 16);
        const d = Math.hypot(q.x - x, q.y - y);
        if (d < bestD) {
          bestD = d;
          best = cv;
        }
      }
    }
    return best;
  };

  useEffect(() => {
    const c = canvasRef.current!;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const q = local(e);
      if (e.shiftKey) {
        camT.current.x += e.deltaY / camT.current.k;
        autoFit.current = false;
        return;
      }
      const f = Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0016));
      zoomAt(f, q.x, q.y);
    };
    c.addEventListener("wheel", onWheel, { passive: false });
    return () => c.removeEventListener("wheel", onWheel);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /** The gap between two fingers, and the point halfway between them. */
  const span = () => {
    const [a, b] = [...fingers.current.values()];
    return { d: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)), x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
  };

  const onPointerDown = (e: React.PointerEvent) => {
    if (e.button !== 0) return;
    const q = local(e);
    canvasRef.current!.setPointerCapture(e.pointerId);
    if (e.pointerType === "touch") {
      fingers.current.set(e.pointerId, q);
      if (fingers.current.size > 1) {
        // A second finger: this is a pinch, not a drag or a tap.
        drag.current = null;
        dragged.current = null;
        return;
      }
    }
    const id = hitNode(q.x, q.y, e.pointerType === "touch" ? 14 : 0);
    drag.current = { kind: id ? "node" : "pan", id, x0: q.x, y0: q.y, lx: q.x, ly: q.y, moved: false };
  };

  const onPointerMove = (e: React.PointerEvent) => {
    const q = local(e);
    if (fingers.current.has(e.pointerId)) {
      const was = fingers.current.size === 2 ? span() : null;
      fingers.current.set(e.pointerId, q);
      if (was) {
        const now = span();
        zoomAt(now.d / was.d, now.x, now.y);
        camT.current.x -= (now.x - was.x) / camT.current.k;
        camT.current.y -= (now.y - was.y) / camT.current.k;
        cam.current = { ...camT.current };
        return;
      }
      if (fingers.current.size > 2) return;
    }
    const d = drag.current;
    if (d) {
      if (!d.moved && Math.hypot(q.x - d.x0, q.y - d.y0) > 4) {
        d.moved = true;
        if (d.kind === "node") {
          dragged.current = d.id;
          autoFit.current = false; // the camera holds still while you hold an idea
          if (P.current.layout === "constellation") alpha.current = Math.max(alpha.current, 0.35);
        }
      }
      if (d.moved) {
        if (d.kind === "pan") {
          camT.current.x -= (q.x - d.lx) / cam.current.k;
          camT.current.y -= (q.y - d.ly) / cam.current.k;
          cam.current.x = camT.current.x;
          cam.current.y = camT.current.y;
          autoFit.current = false;
        } else if (d.id) {
          const b = bodies.current.get(d.id);
          const wpt = toWorld(q.x, q.y);
          if (b) {
            b.x = wpt.x;
            b.y = wpt.y;
            b.vx = b.vy = 0;
          }
        }
        d.lx = q.x;
        d.ly = q.y;
      }
      return;
    }
    const id = hitNode(q.x, q.y);
    if (id !== hoverRef.current) setHoverId(id);
    let edge: { text: string } | null = null;
    if (!id) {
      edge = hitEdge(q.x, q.y);
      setHoverEdge(edge ? { text: edge.text, x: q.x, y: q.y } : null);
    } else if (hoverEdge) setHoverEdge(null);
    // Radiant: name the ring under the pointer, when no idea or link is.
    const ring =
      !id && !edge && P.current.layout === "radiant" && weights.current.radiant > 0.6
        ? (() => {
            const w = toWorld(q.x, q.y);
            return ringAt(geo.current.radial, w.x / stretch(), w.y, 8 / cam.current.k);
          })()
        : null;
    const prev = ringHover.current;
    if (!ring) {
      if (prev) {
        ringHover.current = null;
        setRingTip(null);
      }
      return;
    }
    ringHover.current = { depth: ring.depth, subject: ring.subject };
    const on = geo.current.radial.nodes.filter(
      (n) => n.depth === ring.depth && (!ring.subject || n.concept.subject === ring.subject)
    );
    const lit = on.filter((n) => (analysis.byId.get(n.concept.id)?.mastery ?? n.concept.mastery) >= LIT).length;
    const step = ring.depth === 0 ? "Foundations" : `Step ${ring.depth}`;
    setRingTip({
      title: ring.label ? `${step} · ${ring.label}` : step,
      meta: on.length ? `${on.length} ${on.length === 1 ? "idea" : "ideas"}, ${lit} lit` : "no ideas here yet",
      x: q.x,
      y: q.y,
    });
  };

  const onPointerUp = (e: React.PointerEvent) => {
    fingers.current.delete(e.pointerId);
    const d = drag.current;
    drag.current = null;
    if (!d) return;
    if (d.kind === "node" && d.moved && d.id) {
      const b = bodies.current.get(d.id);
      // In Constellation an idea you place stays where you put it; elsewhere it springs home.
      if (b && P.current.layout === "constellation") b.pinned = true;
      dragged.current = null;
      return;
    }
    dragged.current = null;
    if (!d.moved) P.current.onSelect(d.kind === "node" ? d.id : null, e.shiftKey);
  };

  const onDoubleClick = (e: React.MouseEvent) => {
    const q = local(e);
    const id = hitNode(q.x, q.y);
    if (!id) {
      autoFit.current = true;
      return;
    }
    const b = bodies.current.get(id)!;
    if (b.pinned) {
      b.pinned = false;
      alpha.current = Math.max(alpha.current, 0.3);
      return;
    }
    autoFit.current = false;
    camT.current = { x: b.x, y: b.y, k: Math.max(camT.current.k * 1.6, kRef.current * 1.8) };
  };

  const onContextMenu = (e: React.MouseEvent) => {
    e.preventDefault();
    const q = local(e);
    P.current.onContext(hitNode(q.x, q.y), q.x, q.y);
  };

  // minimap: click or drag to move the view
  const onMini = (e: React.PointerEvent) => {
    if (e.type === "pointerdown") (e.target as HTMLElement).setPointerCapture(e.pointerId);
    else if (!(e.buttons & 1)) return;
    const r = (e.target as HTMLElement).getBoundingClientRect();
    const g = miniGeo.current;
    const x = g.x0 + (e.clientX - r.left - g.ox) / g.s;
    const y = g.y0 + (e.clientY - r.top - g.oy) / g.s;
    camT.current = { ...camT.current, x, y };
    if (e.type === "pointermove") {
      cam.current.x = x;
      cam.current.y = y;
    }
    autoFit.current = false;
  };

  const hovered = hoverId ? analysis.byId.get(hoverId) : null;
  const focusOrder = useMemo(
    () => [...radial.nodes].sort((a, b) => a.depth - b.depth || a.angle - b.angle),
    [radial]
  );
  const grabbing = drag.current?.moved;

  return (
    <div ref={wrapRef} className="sky">
      <canvas
        ref={canvasRef}
        className="sky-canvas"
        style={{ cursor: grabbing ? "grabbing" : hoverId ? "pointer" : "grab" }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={(e) => {
          fingers.current.delete(e.pointerId);
          drag.current = null;
          dragged.current = null;
        }}
        onPointerLeave={() => {
          setHoverId(null);
          setHoverEdge(null);
          ringHover.current = null;
          setRingTip(null);
        }}
        onDoubleClick={onDoubleClick}
        onContextMenu={onContextMenu}
        role="img"
        aria-label={`Map of ${graph.concepts.length} concepts. Brighter means better understood. Drag to move, scroll to zoom. Arrow keys walk between ideas, [ and ] follow what they rest on and open, ? lists every key.`}
      />
      {hovered && hoverId !== selectedId && (
        <div ref={hoverCardRef} className="sky-hover" role="tooltip" key={hovered.id}>
          <span className="sky-hover-name">{hovered.name}</span>
          <span className="sky-hover-meta">
            <i style={{ background: rgba(temperature(pal.current ?? readPalette(), hovered.mastery), 1) }} />
            {Math.round(hovered.mastery * 100)}% {masteryWord(hovered.mastery)}
            <span className="sky-hover-sep">·</span>
            rests on {analysis.prereqs.get(hovered.id)?.length ?? 0}, opens {analysis.unlocks.get(hovered.id)?.length ?? 0}
          </span>
          {(analysis.frontier.has(hovered.id) || hovered.due_for_review || hovered.unresolved_misconception_count > 0) && (
            <span className="sky-hover-tags">
              {analysis.frontier.has(hovered.id) && <b className="tag tag-ready">Ready to learn</b>}
              {hovered.due_for_review && <b className="tag tag-due">Fading</b>}
              {hovered.unresolved_misconception_count > 0 && <b className="tag tag-shadow">Misconception</b>}
            </span>
          )}
        </div>
      )}
      {ringTip && !hoverId && !hoverEdge && (
        <div className="sky-edge-tip sky-ring-tip" style={{ left: ringTip.x, top: ringTip.y }} role="tooltip">
          <b>{ringTip.title}</b>
          <span>{ringTip.meta}</span>
        </div>
      )}
      {hoverEdge && !hoverId && (
        <div className="sky-edge-tip" style={{ left: hoverEdge.x, top: hoverEdge.y }} role="tooltip">
          {hoverEdge.text}
        </div>
      )}
      <canvas
        ref={miniRef}
        className="sky-mini"
        style={{ right: (props.rightInset ?? 0) + 20 }}
        onPointerDown={onMini}
        onPointerMove={onMini}
        aria-hidden="true"
      />
      <ul className="sr-only">
        {focusOrder.map((n) => (
          <li key={n.concept.id}>
            <button type="button" onClick={() => props.onSelect(n.concept.id, false)}>
              {n.concept.name}, {Math.round(n.concept.mastery * 100)}% understood
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
});

export type { Palette };

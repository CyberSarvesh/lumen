import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { FullGraphResponse, LearningPathResponse } from "../types/lumen";
import {
  layoutConcepts,
  readPalette,
  ringRadius,
  rgba,
  temperature,
  masteryWord,
  type Layout,
  type Palette,
  type PlacedConcept,
} from "../lib/light";

export interface Shadow {
  rootId: string;
  blocked: string[];
}

interface SkyCanvasProps {
  graph: FullGraphResponse;
  shadows: Shadow[];
  path: LearningPathResponse | null;
  selectedId: string | null;
  onSelect: (id: string | null) => void;
  /** Concept whose mastery just changed: it re-ignites. */
  flashId?: string | null;
  /** Space to keep clear at the bottom for overlaid content, in px. */
  bottomInset?: number;
  /** Space to keep clear at the right (an open inspector), in px. */
  rightInset?: number;
  theme: string;
}

const IGNITE_MS = 1800;
const FLASH_MS = 1400;
const LABEL_FONT = '500 12px "Instrument Sans Variable", system-ui, sans-serif';
const SECTOR_FONT = 'italic 400 16px "Newsreader Variable", Georgia, serif';

/** A fixed, seeded scatter of faint stars, so the sky is the same every visit. */
function makeStars(count: number) {
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
  return Array.from({ length: count }, () => ({
    x: rnd(),
    y: rnd(),
    r: rnd() < 0.08 ? 1.1 : 0.6,
    a: 0.08 + rnd() * 0.22,
  }));
}

const smooth = (t: number) => {
  const c = Math.min(1, Math.max(0, t));
  return c * c * (3 - 2 * c);
};

interface Geometry {
  cx: number;
  cy: number;
  R: number;
}

export const SkyCanvas: React.FC<SkyCanvasProps> = ({
  graph,
  shadows,
  path,
  selectedId,
  onSelect,
  flashId,
  bottomInset = 0,
  rightInset = 0,
  theme,
}) => {
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [hoverId, setHoverId] = useState<string | null>(null);
  const igniteStart = useRef<number | null>(null);
  const flashes = useRef(new Map<string, number>());
  const frame = useRef<number | null>(null);
  const positions = useRef<{ id: string; x: number; y: number; r: number }[]>([]);

  const stars = useMemo(() => makeStars(140), []);
  const layout: Layout = useMemo(
    () => layoutConcepts(graph.concepts, graph.edges),
    [graph.concepts, graph.edges]
  );

  // Size to the container.
  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const ro = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      setSize({ w: Math.round(width), h: Math.round(height) });
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Ignite once when the graph first arrives (light spreads outward from the centre).
  useEffect(() => {
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    igniteStart.current = reduce ? -Infinity : performance.now();
  }, [layout]);

  useEffect(() => {
    if (flashId) flashes.current.set(flashId, performance.now());
  }, [flashId]);

  const geometry = useCallback((): Geometry => {
    const usableW = size.w - rightInset;
    const usableH = size.h - bottomInset;
    // On narrower windows the headline column would sit on the map, so the map
    // moves into the space to its right instead.
    const left = usableW < 1300 && rightInset === 0 ? 330 : 0;
    const regionW = usableW - left;
    const R = Math.max(80, Math.min(regionW / 2 - 150, usableH / 2 - 62));
    return { cx: left + regionW / 2, cy: usableH / 2 + 18, R };
  }, [size, bottomInset, rightInset]);

  const draw = useCallback(
    (now: number): boolean => {
      const canvas = canvasRef.current;
      if (!canvas || size.w === 0) return false;
      const dpr = window.devicePixelRatio || 1;
      if (canvas.width !== size.w * dpr || canvas.height !== size.h * dpr) {
        canvas.width = size.w * dpr;
        canvas.height = size.h * dpr;
      }
      const ctx = canvas.getContext("2d");
      if (!ctx) return false;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, size.w, size.h);

      const pal = readPalette();
      const night = pal.night;
      const geo = geometry();
      const { cx, cy, R } = geo;
      const px = (n: PlacedConcept) => ({ x: cx + n.x * R, y: cy + n.y * R });

      const t = igniteStart.current === null ? 0 : (now - igniteStart.current) / IGNITE_MS;
      const ignition = (n: PlacedConcept) =>
        smooth((t - (n.depth / layout.maxDepth) * 0.55) / 0.45);
      let animating = t < 1.05;

      const pathNodes = new Set(path?.highlighted_node_ids ?? []);
      if (path) pathNodes.add(path.target_id);
      const blocked = new Set(shadows.flatMap((s) => s.blocked));
      const roots = new Set(shadows.map((s) => s.rootId));

      // What you are looking at: the hovered idea, else the selected one. Its
      // neighbours stay bright and everything else steps back a little.
      const lookId = hoverId ?? selectedId;
      const near = new Set<string>();
      if (lookId) {
        near.add(lookId);
        for (const e of graph.edges) {
          if (e.source === lookId) near.add(e.target);
          if (e.target === lookId) near.add(e.source);
        }
      }
      const fadeOf = (id: string) => {
        let f = 1;
        if (path && !pathNodes.has(id)) f *= 0.3;
        if (lookId && !near.has(id)) f *= 0.42;
        return f;
      };
      // A shadow is drawn in full only while you look at it.
      const litShadow = (s: Shadow) =>
        lookId !== null && (s.rootId === lookId || s.blocked.includes(lookId));

      // 0. The night sky: faint fixed stars behind everything, for depth.
      if (night) {
        ctx.save();
        for (const st of stars) {
          ctx.fillStyle = rgba(pal.textSoft, st.a * Math.min(1, t * 1.4 + 0.2));
          ctx.beginPath();
          ctx.arc(st.x * size.w, st.y * size.h, st.r, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }

      // 1. The source: foundations sit in the light.
      const src = ctx.createRadialGradient(cx, cy, 0, cx, cy, R * 1.1);
      const warm = temperature(pal, 0.75);
      src.addColorStop(0, rgba(warm, night ? 0.15 * Math.min(1, t * 2) : 0.09));
      src.addColorStop(0.4, rgba(warm, night ? 0.045 : 0.025));
      src.addColorStop(1, rgba(warm, 0));
      ctx.fillStyle = src;
      ctx.fillRect(0, 0, size.w, size.h);

      // 2. Isolux rings: one per prerequisite step.
      ctx.save();
      ctx.setLineDash([1, 6]);
      ctx.lineWidth = 1;
      for (let d = 0; d <= layout.maxDepth; d++) {
        ctx.strokeStyle = rgba(pal.textSoft, night ? 0.13 : 0.2);
        ctx.beginPath();
        ctx.arc(cx, cy, ringRadius(d, layout.maxDepth) * R, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.restore();

      // 3. Subject names, set along the outside like a dial.
      ctx.save();
      ctx.font = SECTOR_FONT;
      ctx.fillStyle = rgba(pal.textSoft, night ? 0.62 : 0.8);
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      const sectorBoxes: { x0: number; y0: number; x1: number; y1: number }[] = [];
      for (const s of layout.sectors) {
        if (!graph.concepts.some((c) => c.subject === s.subject)) continue;
        const a = (s.start + s.end) / 2;
        const r = R + 46;
        const sx = cx + Math.cos(a) * r;
        const sy = cy + Math.sin(a) * r;
        ctx.fillText(s.label, sx, sy);
        const w = ctx.measureText(s.label).width;
        sectorBoxes.push({ x0: sx - w / 2 - 4, y0: sy - 10, x1: sx + w / 2 + 4, y1: sy + 10 });
      }
      ctx.restore();

      // 4. Shadows: a misconception throws a violet ray onto every idea it blocks.
      //    At rest the rays are a whisper; looking at the idea brings them up.
      ctx.save();
      ctx.lineCap = "round";
      for (const s of shadows) {
        const root = layout.byId.get(s.rootId);
        if (!root) continue;
        const pr = px(root);
        const on = litShadow(s);
        for (const id of s.blocked) {
          const b = layout.byId.get(id);
          if (!b) continue;
          const pb = px(b);
          const g = ctx.createLinearGradient(pr.x, pr.y, pb.x, pb.y);
          g.addColorStop(0, rgba(pal.shadow, on ? 0.6 : night ? 0.2 : 0.16));
          g.addColorStop(1, rgba(pal.shadow, on ? 0.12 : 0.02));
          ctx.strokeStyle = g;
          ctx.lineWidth = on ? 2.5 : 1.25;
          ctx.setLineDash(on ? [] : [2, 5]);
          ctx.beginPath();
          ctx.moveTo(pr.x, pr.y);
          ctx.lineTo(pb.x, pb.y);
          ctx.stroke();
          if (on) {
            const pool = ctx.createRadialGradient(pb.x, pb.y, 0, pb.x, pb.y, 18);
            pool.addColorStop(0, rgba(pal.shadow, night ? 0.32 : 0.18));
            pool.addColorStop(1, rgba(pal.shadow, 0));
            ctx.fillStyle = pool;
            ctx.beginPath();
            ctx.arc(pb.x, pb.y, 18, 0, Math.PI * 2);
            ctx.fill();
          }
        }
      }
      ctx.restore();

      // 5. Edges.
      for (const e of graph.edges) {
        const a = layout.byId.get(e.source);
        const b = layout.byId.get(e.target);
        if (!a || !b) continue;
        const pa = px(a);
        const pb = px(b);
        const m = Math.min(a.concept.mastery * ignition(a), b.concept.mastery * ignition(b));
        const touches = lookId !== null && (e.source === lookId || e.target === lookId);
        const faded = touches ? 1 : Math.min(fadeOf(e.source), fadeOf(e.target));
        ctx.save();
        if (e.edge_type === "PREREQUISITE_OF" || e.edge_type === "PART_OF") {
          // Light travels along a prerequisite only as far as you understand it.
          const grad = ctx.createLinearGradient(pa.x, pa.y, pb.x, pb.y);
          const boost = touches ? 0.3 : 0;
          grad.addColorStop(0, rgba(temperature(pal, a.concept.mastery), (0.14 + 0.5 * m + boost) * faded));
          grad.addColorStop(1, rgba(temperature(pal, b.concept.mastery), (0.08 + 0.36 * m + boost) * faded));
          ctx.strokeStyle = grad;
          ctx.lineWidth = (touches ? 1.6 : 0.9) + 1.1 * m;
          ctx.beginPath();
          ctx.moveTo(pa.x, pa.y);
          ctx.lineTo(pb.x, pb.y);
          ctx.stroke();
        } else {
          // Bridges between subjects bow through the source.
          ctx.setLineDash([2, 5]);
          ctx.strokeStyle = rgba(pal.textSoft, (night ? 0.24 : 0.3) * faded + (touches ? 0.3 : 0));
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(pa.x, pa.y);
          ctx.quadraticCurveTo(
            cx + ((pa.x + pb.x) / 2 - cx) * 0.3,
            cy + ((pa.y + pb.y) / 2 - cy) * 0.3,
            pb.x,
            pb.y
          );
          ctx.stroke();
        }
        ctx.restore();
      }

      // 6. The path beam to a goal.
      if (path) {
        ctx.save();
        ctx.lineCap = "round";
        ctx.strokeStyle = rgba(temperature(pal, 0.92), night ? 0.9 : 0.85);
        ctx.shadowColor = rgba(temperature(pal, 0.8), 0.9);
        ctx.shadowBlur = night ? 14 : 0;
        ctx.lineWidth = 2.5;
        for (const [s, tId] of path.highlighted_edges) {
          const a = layout.byId.get(s);
          const b = layout.byId.get(tId);
          if (!a || !b) continue;
          const pa = px(a);
          const pb = px(b);
          ctx.beginPath();
          ctx.moveTo(pa.x, pa.y);
          ctx.lineTo(pb.x, pb.y);
          ctx.stroke();
        }
        ctx.restore();
      }

      // 7. Concepts: a glow (light) and a core (the idea itself).
      const placed: { id: string; x: number; y: number; r: number }[] = [];
      ctx.save();
      ctx.globalCompositeOperation = night ? "lighter" : "source-over";
      for (const n of layout.nodes) {
        const { x, y } = px(n);
        const ig = ignition(n);
        const m = n.concept.mastery * ig;
        const fade = fadeOf(n.concept.id);
        const col = temperature(pal, m);
        const glowR = (night ? 9 + 25 * m : 8 + 16 * m) * (0.6 + 0.4 * n.concept.importance);
        const flashAt = flashes.current.get(n.concept.id);
        const flash = flashAt ? 1 - (now - flashAt) / FLASH_MS : 0;
        if (flash > 0) animating = true;
        else if (flashAt) flashes.current.delete(n.concept.id);

        const rr = glowR * (1 + flash * 1.4);
        const g = ctx.createRadialGradient(x, y, 0, x, y, rr);
        g.addColorStop(0, rgba(col, (night ? 0.5 : 0.2) * m * m * fade + flash * 0.55));
        g.addColorStop(1, rgba(col, 0));
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(x, y, rr, 0, Math.PI * 2);
        ctx.fill();

        if (flash > 0) {
          // The idea re-ignites: a ring of light expands from it once.
          ctx.strokeStyle = rgba(col, flash * 0.8);
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.arc(x, y, 8 + (1 - flash) * 46, 0, Math.PI * 2);
          ctx.stroke();
        }
      }
      ctx.restore();

      for (const n of layout.nodes) {
        const { x, y } = px(n);
        const id = n.concept.id;
        const m = n.concept.mastery * ignition(n);
        const fade = fadeOf(id);
        const core = 2.6 + 3.4 * n.concept.importance + (night ? 0 : 0.6 * m);
        const col = temperature(pal, m);
        if (night) {
          ctx.fillStyle = rgba(col, (0.4 + 0.6 * Math.max(m, 0.2)) * Math.max(fade, 0.35));
          ctx.beginPath();
          ctx.arc(x, y, core, 0, Math.PI * 2);
          ctx.fill();
          if (m < 0.3) {
            // Unlit ideas are still there: a faint outline keeps them findable.
            ctx.strokeStyle = rgba(pal.textSoft, 0.28 * fade);
            ctx.lineWidth = 1;
            ctx.stroke();
          } else if (m > 0.6) {
            // A hot core: the brightest ideas have a white-hot centre.
            ctx.fillStyle = rgba(pal.text, 0.85 * (m - 0.6) * 2.5 * fade);
            ctx.beginPath();
            ctx.arc(x, y, core * 0.45, 0, Math.PI * 2);
            ctx.fill();
          }
        } else {
          // Daylight: understanding is ink. Lit ideas are solid; unlit ones are hollow.
          ctx.beginPath();
          ctx.arc(x, y, core, 0, Math.PI * 2);
          if (m >= 0.3) {
            ctx.fillStyle = rgba(col, (0.35 + 0.65 * m) * Math.max(fade, 0.3));
            ctx.fill();
            ctx.strokeStyle = rgba(pal.bg, 0.9);
            ctx.lineWidth = 1.5;
            ctx.stroke();
          } else {
            ctx.fillStyle = rgba(pal.bg, 1);
            ctx.fill();
            ctx.strokeStyle = rgba(col, 0.75 * Math.max(fade, 0.35));
            ctx.lineWidth = 1.4;
            ctx.stroke();
          }
        }

        if (blocked.has(id)) {
          ctx.strokeStyle = rgba(pal.shadow, (lookId ? 0.65 : 0.4) * fade);
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.arc(x, y, core + 3, 0, Math.PI * 2);
          ctx.stroke();
        }
        if (roots.has(id)) {
          // An absorption band: the light is interrupted here.
          ctx.strokeStyle = rgba(pal.shadow, 0.95 * Math.max(fade, 0.5));
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(x, y, core + 4.5, 0, Math.PI * 2);
          ctx.stroke();
          ctx.strokeStyle = rgba(pal.shadow, 0.35 * Math.max(fade, 0.5));
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.arc(x, y, core + 8.5, 0, Math.PI * 2);
          ctx.stroke();
        }
        if (id === selectedId || id === hoverId) {
          ctx.strokeStyle = rgba(pal.text, id === selectedId ? 0.95 : 0.6);
          ctx.lineWidth = 1.25;
          ctx.beginPath();
          ctx.arc(x, y, core + (roots.has(id) ? 12 : 8), 0, Math.PI * 2);
          ctx.stroke();
        }
        placed.push({ id, x, y, r: Math.max(core + 8, 12) });
      }
      positions.current = placed;

      // 8. Labels, set outward from the source. Placed most-important first; a
      //    label that would sit on another label or on an idea is left off until
      //    you hover it. Quiet, unlit, minor ideas wait for a hover too.
      ctx.save();
      ctx.font = LABEL_FONT;
      const taken: { x0: number; y0: number; x1: number; y1: number }[] = placed.map((p) => {
        const k = Math.max(3, p.r - 6);
        return { x0: p.x - k, y0: p.y - k, x1: p.x + k, y1: p.y + k };
      });
      taken.push(...sectorBoxes);
      const rank = (n: PlacedConcept) => {
        const id = n.concept.id;
        if (id === selectedId || id === hoverId) return 10;
        if (roots.has(id) || pathNodes.has(id)) return 5;
        if (near.has(id)) return 4;
        return n.concept.importance + n.concept.mastery * 0.5;
      };
      const wanted = (n: PlacedConcept) =>
        rank(n) >= 4 || n.concept.mastery >= 0.45 || n.concept.importance >= 0.7 || graph.concepts.length < 20;
      ctx.lineJoin = "round";
      for (const n of [...layout.nodes].sort((a, b) => rank(b) - rank(a))) {
        if (!wanted(n)) continue;
        const { x, y } = px(n);
        const id = n.concept.id;
        const m = n.concept.mastery;
        const emphasis = id === selectedId || id === hoverId;
        const fade = fadeOf(id);
        const ux = Math.cos(n.angle);
        const uy = Math.sin(n.angle);
        const off = 10 + 3.5 * n.concept.importance + (roots.has(id) ? 5 : 0);
        let align: CanvasTextAlign = ux > 0.3 ? "left" : ux < -0.3 ? "right" : "center";
        let tx = x + ux * off;
        const ty = y + uy * off + (uy > 0.3 ? 7 : uy < -0.3 ? -7 : 0);
        const w = ctx.measureText(n.concept.name).width;
        // Near the canvas edge, a label turns back inward rather than being cut off.
        if (align === "left" && tx + w > size.w - rightInset - 8) {
          align = "right";
          tx = x - off;
        } else if (align === "right" && tx - w < 8) {
          align = "left";
          tx = x + off;
        }
        const x0 = align === "left" ? tx : align === "right" ? tx - w : tx - w / 2;
        const box = { x0: x0 - 3, y0: ty - 8, x1: x0 + w + 3, y1: ty + 8 };
        const own = placed.find((p) => p.id === id)!;
        const clash = taken.some(
          (b) =>
            box.x0 < b.x1 &&
            box.x1 > b.x0 &&
            box.y0 < b.y1 &&
            box.y1 > b.y0 &&
            // its own idea doesn't count
            !(Math.abs((b.x0 + b.x1) / 2 - own.x) < 0.5 && Math.abs((b.y0 + b.y1) / 2 - own.y) < 0.5)
        );
        // Selected, hovered, misconception and on-path ideas are always named.
        if (clash && rank(n) < 5) continue;
        taken.push(box);
        if (id === hoverId && hoverId !== selectedId) continue; // the hover card names it
        ctx.textAlign = align;
        ctx.textBaseline = "middle";
        const alpha = emphasis ? 1 : (night ? 0.55 + 0.45 * m : 0.7 + 0.3 * m) * fade * Math.min(1, t * 1.5 + 0.3);
        // A halo of sky behind each label keeps it legible over rays and edges.
        ctx.strokeStyle = rgba(pal.bg, 0.85 * alpha);
        ctx.lineWidth = 3.5;
        ctx.strokeText(n.concept.name, tx, ty);
        ctx.fillStyle = emphasis
          ? rgba(pal.text, 1)
          : rgba(m >= 0.65 && night ? pal.text : pal.textSoft, alpha);
        ctx.fillText(n.concept.name, tx, ty);
      }
      ctx.restore();

      return animating;
    },
    [size, geometry, graph, layout, path, shadows, selectedId, hoverId, stars, rightInset]
  );

  // Draw on every change (synchronously, so a view transition's snapshot sees
  // the new frame); keep animating only while light is still spreading.
  useLayoutEffect(() => {
    const loop = (now: number) => {
      const more = draw(now);
      frame.current = more ? requestAnimationFrame(loop) : null;
    };
    if (frame.current) cancelAnimationFrame(frame.current);
    const more = draw(performance.now());
    frame.current = more ? requestAnimationFrame(loop) : null;
    return () => {
      if (frame.current) cancelAnimationFrame(frame.current);
    };
  }, [draw, theme, flashId]);

  const hit = (e: React.MouseEvent) => {
    const rect = canvasRef.current!.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    let best: string | null = null;
    let bestD = Infinity;
    for (const p of positions.current) {
      const d = Math.hypot(p.x - x, p.y - y);
      if (d < p.r && d < bestD) {
        best = p.id;
        bestD = d;
      }
    }
    return best;
  };

  const focusOrder = useMemo(
    () => [...layout.nodes].sort((a, b) => a.depth - b.depth || a.angle - b.angle),
    [layout]
  );

  return (
    <div ref={wrapRef} className="sky">
      <canvas
        ref={canvasRef}
        className="sky-canvas"
        style={{ width: size.w, height: size.h, cursor: hoverId ? "pointer" : "default" }}
        onMouseMove={(e) => setHoverId(hit(e))}
        onMouseLeave={() => setHoverId(null)}
        onClick={(e) => onSelect(hit(e))}
        role="img"
        aria-label={`Map of ${graph.concepts.length} concepts. Brighter means better understood.`}
      />
      {hoverId && hoverId !== selectedId && <HoverCard id={hoverId} graph={graph} positions={positions.current} />}
      {/* Keyboard and screen-reader access to the same concepts. */}
      <ul className="sr-only">
        {focusOrder.map((n) => (
          <li key={n.concept.id}>
            <button type="button" onClick={() => onSelect(n.concept.id)}>
              {n.concept.name}, {Math.round(n.concept.mastery * 100)}% understood
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
};

/** A small card that names the idea under the pointer and how bright it is. */
const HoverCard: React.FC<{
  id: string;
  graph: FullGraphResponse;
  positions: { id: string; x: number; y: number; r: number }[];
}> = ({ id, graph, positions }) => {
  const p = positions.find((q) => q.id === id);
  const c = graph.concepts.find((q) => q.id === id);
  if (!p || !c) return null;
  const pal = readPalette();
  return (
    <div className="sky-hover" style={{ left: p.x, top: p.y - p.r - 6 }} role="tooltip">
      <span className="sky-hover-name">{c.name}</span>
      <span className="sky-hover-meta">
        <i style={{ background: rgba(temperature(pal, c.mastery), 1) }} />
        {Math.round(c.mastery * 100)}% {masteryWord(c.mastery)}
      </span>
    </div>
  );
};

export type { Palette };

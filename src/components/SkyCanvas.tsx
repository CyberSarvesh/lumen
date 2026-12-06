import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { FullGraphResponse, LearningPathResponse } from "../types/lumen";
import {
  layoutConcepts,
  readPalette,
  ringRadius,
  rgba,
  temperature,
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
const LABEL_FONT = '500 12px "Atkinson Hyperlegible Next Variable", system-ui, sans-serif';
const SECTOR_FONT = 'italic 400 15px "STIX Two Text Variable", Georgia, serif';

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
    const R = Math.max(80, Math.min(usableW / 2 - 150, usableH / 2 - 62));
    return { cx: usableW / 2, cy: usableH / 2 + 18, R };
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
      const geo = geometry();
      const { cx, cy, R } = geo;
      const px = (n: PlacedConcept) => ({ x: cx + n.x * R, y: cy + n.y * R });

      const t = igniteStart.current === null ? 0 : (now - igniteStart.current) / IGNITE_MS;
      const ignition = (n: PlacedConcept) =>
        smooth((t - (n.depth / layout.maxDepth) * 0.55) / 0.45);
      let animating = t < 1.05;

      const pathNodes = new Set(path?.highlighted_node_ids ?? []);
      if (path) pathNodes.add(path.target_id);
      const dimmed = (id: string) => path !== null && !pathNodes.has(id);
      const blocked = new Set(shadows.flatMap((s) => s.blocked));
      const roots = new Set(shadows.map((s) => s.rootId));

      // 1. The source: foundations sit in the light.
      const src = ctx.createRadialGradient(cx, cy, 0, cx, cy, R * 1.05);
      const warm = temperature(pal, 0.75);
      src.addColorStop(0, rgba(warm, pal.night ? 0.16 * Math.min(1, t * 2) : 0.1));
      src.addColorStop(0.45, rgba(warm, pal.night ? 0.05 : 0.03));
      src.addColorStop(1, rgba(warm, 0));
      ctx.fillStyle = src;
      ctx.fillRect(0, 0, size.w, size.h);

      // 2. Isolux rings: one per prerequisite step.
      ctx.save();
      ctx.setLineDash([1.5, 7]);
      ctx.lineWidth = 1;
      for (let d = 0; d <= layout.maxDepth; d++) {
        ctx.strokeStyle = rgba(pal.textSoft, pal.night ? 0.16 : 0.22);
        ctx.beginPath();
        ctx.arc(cx, cy, ringRadius(d, layout.maxDepth) * R, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.restore();

      // 3. Subject names, set along the outside like a dial.
      ctx.save();
      ctx.font = SECTOR_FONT;
      ctx.fillStyle = rgba(pal.textSoft, 0.75);
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      for (const s of layout.sectors) {
        if (!graph.concepts.some((c) => c.subject === s.subject)) continue;
        const a = (s.start + s.end) / 2;
        const r = R + 44;
        ctx.fillText(s.label, cx + Math.cos(a) * r, cy + Math.sin(a) * r);
      }
      ctx.restore();

      // 4. Shadows: a misconception throws a soft violet ray onto every idea it
      //    blocks, fading as it travels, and pools around each one it reaches.
      ctx.save();
      ctx.lineCap = "round";
      for (const s of shadows) {
        const root = layout.byId.get(s.rootId);
        if (!root) continue;
        const pr = px(root);
        for (const id of s.blocked) {
          const b = layout.byId.get(id);
          if (!b) continue;
          const pb = px(b);
          const g = ctx.createLinearGradient(pr.x, pr.y, pb.x, pb.y);
          g.addColorStop(0, rgba(pal.shadow, pal.night ? 0.28 : 0.2));
          g.addColorStop(1, rgba(pal.shadow, pal.night ? 0.05 : 0.04));
          ctx.strokeStyle = g;
          ctx.lineWidth = 7;
          ctx.beginPath();
          ctx.moveTo(pr.x, pr.y);
          ctx.lineTo(pb.x, pb.y);
          ctx.stroke();
          const pool = ctx.createRadialGradient(pb.x, pb.y, 0, pb.x, pb.y, 22);
          pool.addColorStop(0, rgba(pal.shadow, pal.night ? 0.3 : 0.18));
          pool.addColorStop(1, rgba(pal.shadow, 0));
          ctx.fillStyle = pool;
          ctx.beginPath();
          ctx.arc(pb.x, pb.y, 22, 0, Math.PI * 2);
          ctx.fill();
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
        const faded = dimmed(e.source) || dimmed(e.target) ? 0.25 : 1;
        ctx.save();
        if (e.edge_type === "PREREQUISITE_OF" || e.edge_type === "PART_OF") {
          // Light travels along a prerequisite only as far as you understand it.
          const grad = ctx.createLinearGradient(pa.x, pa.y, pb.x, pb.y);
          grad.addColorStop(0, rgba(temperature(pal, a.concept.mastery), (0.16 + 0.55 * m) * faded));
          grad.addColorStop(1, rgba(temperature(pal, b.concept.mastery), (0.1 + 0.4 * m) * faded));
          ctx.strokeStyle = grad;
          ctx.lineWidth = 1 + 1.2 * m;
          ctx.beginPath();
          ctx.moveTo(pa.x, pa.y);
          ctx.lineTo(pb.x, pb.y);
          ctx.stroke();
        } else {
          // Bridges between subjects bow through the source.
          ctx.setLineDash([2, 5]);
          ctx.strokeStyle = rgba(pal.textSoft, (pal.night ? 0.3 : 0.35) * faded);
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
        ctx.strokeStyle = rgba(temperature(pal, 0.92), 0.9);
        ctx.shadowColor = rgba(temperature(pal, 0.8), 0.9);
        ctx.shadowBlur = pal.night ? 14 : 4;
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
      ctx.globalCompositeOperation = pal.night ? "lighter" : "source-over";
      for (const n of layout.nodes) {
        const { x, y } = px(n);
        const ig = ignition(n);
        const m = n.concept.mastery * ig;
        const fade = dimmed(n.concept.id) ? 0.3 : 1;
        const col = temperature(pal, m);
        const glowR = (10 + 34 * m) * (0.6 + 0.4 * n.concept.importance);
        const flashAt = flashes.current.get(n.concept.id);
        const flash = flashAt ? 1 - (now - flashAt) / FLASH_MS : 0;
        if (flash > 0) animating = true;
        else if (flashAt) flashes.current.delete(n.concept.id);

        const g = ctx.createRadialGradient(x, y, 0, x, y, glowR * (1 + flash * 1.2));
        g.addColorStop(0, rgba(col, (pal.night ? 0.55 : 0.28) * m * fade + flash * 0.5));
        g.addColorStop(1, rgba(col, 0));
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(x, y, glowR * (1 + flash * 1.2), 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();

      for (const n of layout.nodes) {
        const { x, y } = px(n);
        const id = n.concept.id;
        const m = n.concept.mastery * ignition(n);
        const fade = dimmed(id) ? 0.35 : 1;
        const core = 3 + 3.5 * n.concept.importance;
        ctx.fillStyle = rgba(temperature(pal, m), (0.45 + 0.55 * Math.max(m, 0.2)) * fade);
        ctx.beginPath();
        ctx.arc(x, y, core, 0, Math.PI * 2);
        ctx.fill();
        if (m < 0.3) {
          // Unlit ideas are still there: a faint outline keeps them findable.
          ctx.strokeStyle = rgba(pal.textSoft, 0.3 * fade);
          ctx.lineWidth = 1;
          ctx.stroke();
        }

        if (blocked.has(id)) {
          ctx.strokeStyle = rgba(pal.shadow, 0.55 * fade);
          ctx.lineWidth = 1.2;
          ctx.beginPath();
          ctx.arc(x, y, core + 3, 0, Math.PI * 2);
          ctx.stroke();
        }
        if (roots.has(id)) {
          // An absorption band: the light is interrupted here.
          ctx.strokeStyle = rgba(pal.shadow, 0.95);
          ctx.lineWidth = 2.5;
          ctx.beginPath();
          ctx.arc(x, y, core + 5, 0, Math.PI * 2);
          ctx.stroke();
          ctx.strokeStyle = rgba(pal.bg, 0.9);
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.moveTo(x - core - 7, y + core + 7);
          ctx.lineTo(x + core + 7, y - core - 7);
          ctx.stroke();
        }
        if (id === selectedId || id === hoverId) {
          ctx.strokeStyle = rgba(pal.text, id === selectedId ? 0.95 : 0.55);
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.arc(x, y, core + 9, 0, Math.PI * 2);
          ctx.stroke();
        }
        placed.push({ id, x, y, r: Math.max(core + 8, 12) });
      }
      positions.current = placed;

      // 8. Labels, set outward from the source. Placed most-important first;
      //    a label that would collide is left off until you hover its idea.
      ctx.save();
      ctx.font = LABEL_FONT;
      const taken: { x0: number; y0: number; x1: number; y1: number }[] = [];
      const rank = (n: PlacedConcept) => {
        const id = n.concept.id;
        if (id === selectedId || id === hoverId) return 10;
        if (roots.has(id) || pathNodes.has(id)) return 5;
        return n.concept.importance + n.concept.mastery * 0.5;
      };
      for (const n of [...layout.nodes].sort((a, b) => rank(b) - rank(a))) {
        const { x, y } = px(n);
        const id = n.concept.id;
        const m = n.concept.mastery;
        const emphasis = id === selectedId || id === hoverId;
        const fade = dimmed(id) ? 0.35 : 1;
        const ux = Math.cos(n.angle);
        const uy = Math.sin(n.angle);
        const off = 9 + 3.5 * n.concept.importance;
        const align: CanvasTextAlign = ux > 0.3 ? "left" : ux < -0.3 ? "right" : "center";
        const tx = x + ux * off;
        const ty = y + uy * off + (uy > 0.3 ? 7 : uy < -0.3 ? -7 : 0);
        const w = ctx.measureText(n.concept.name).width;
        const x0 = align === "left" ? tx : align === "right" ? tx - w : tx - w / 2;
        const box = { x0: x0 - 3, y0: ty - 9, x1: x0 + w + 3, y1: ty + 9 };
        const clash = taken.some((b) => box.x0 < b.x1 && box.x1 > b.x0 && box.y0 < b.y1 && box.y1 > b.y0);
        if (clash && !emphasis) continue;
        taken.push(box);
        ctx.textAlign = align;
        ctx.textBaseline = "middle";
        ctx.fillStyle = emphasis
          ? rgba(pal.text, 1)
          : rgba(pal.textSoft, (0.6 + 0.4 * m) * fade * Math.min(1, t * 1.5 + 0.3));
        ctx.fillText(n.concept.name, tx, ty);
      }
      ctx.restore();

      return animating;
    },
    [size, geometry, graph, layout, path, shadows, selectedId, hoverId]
  );

  // Draw on every change; keep animating only while light is still spreading.
  useEffect(() => {
    const loop = (now: number) => {
      const more = draw(now);
      frame.current = more ? requestAnimationFrame(loop) : null;
    };
    if (frame.current) cancelAnimationFrame(frame.current);
    frame.current = requestAnimationFrame(loop);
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

export type { Palette };

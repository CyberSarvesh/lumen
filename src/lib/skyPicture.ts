// The map as a picture to share: the same light as the app, composed for a
// still or a short film. Drawn on this computer; nothing here touches a network.
import type { ConceptNode, GraphEdge } from "../types/lumen";
import { LIT } from "./graphMath";
import { SITE } from "./sendLink";
import { layoutConcepts, readPalette, rgba, temperature, type Layout, type Palette } from "./light";

export type PictureShape = "tall" | "wide";
export const SHAPES: Record<PictureShape, { w: number; h: number; label: string }> = {
  tall: { w: 1080, h: 1350, label: "Tall" },
  wide: { w: 1600, h: 900, label: "Wide" },
};

const UI = '"Instrument Sans Variable", system-ui, sans-serif';
const SERIF = '"Newsreader Variable", Georgia, serif';
/** Where someone who sees the picture can find the app. */
const HOME = SITE.replace("https://", "");
const FILAMENT = "M10.5 20.5c1.6-5 3-5 3.9-2.4.9 2.6 2.3 2.6 3.2 0 .9-2.6 2.3-2.6 3.2 0 .6 1.6 1.2 2.4 2.7 2.4";

interface Box {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}
const hits = (a: Box, b: Box) => a.x0 < b.x1 && a.x1 > b.x0 && a.y0 < b.y1 && a.y1 > b.y0;

export interface Scene {
  concepts: ConceptNode[];
  edges: GraphEdge[];
  layout: Layout;
  palette: Palette;
  dust: { x: number; y: number; r: number; a: number }[];
}

/** Everything about a picture that doesn't change from frame to frame. */
export function pictureScene(concepts: ConceptNode[], edges: GraphEdge[]): Scene {
  let seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  return {
    concepts,
    edges,
    layout: layoutConcepts(concepts, edges),
    palette: readPalette(),
    dust: Array.from({ length: 150 }, () => ({ x: rnd(), y: rnd(), r: 0.5 + rnd() * 1.1, a: 0.08 + rnd() * 0.3 })),
  };
}

export const countLit = (masteries: Iterable<number>) => [...masteries].filter((v) => v >= LIT).length;

/** "24 of 100" and "ideas are lit"; one subject says which. */
export function pictureTitle(lit: number, total: number, subject?: string | null): [string, string] {
  return [`${lit} of ${total}`, `${subject ? `${subject} ` : ""}ideas ${lit === 1 ? "is" : "are"} lit`];
}

/** The box a picture has to show, in map units: the whole dial, or one subject's own arc. */
export function pictureBounds(layout: Layout, stretch: number): Box {
  const xs = layout.nodes.map((n) => n.x * stretch);
  const ys = layout.nodes.map((n) => n.y);
  const names = layout.sectors.map((s) => (s.start + s.end) / 2);
  xs.push(0, ...names.map((a) => Math.cos(a) * stretch));
  ys.push(0, ...names.map((a) => Math.sin(a)));
  return { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) };
}

export interface Frame {
  shape: PictureShape;
  mastery: (c: ConceptNode) => number;
  /** How many ideas are lit, when `mastery` is still easing toward its value. */
  lit?: number;
  /** 0 to 1 per idea: how brightly it has just flared. */
  flare?: Map<string, number>;
  subject?: string | null;
  name?: string;
  /** Under the title: a date. */
  caption: string;
}

export function drawPicture(ctx: CanvasRenderingContext2D, scene: Scene, f: Frame) {
  const { w, h } = SHAPES[f.shape];
  const { palette: pl, layout } = scene;
  const night = pl.night;
  const wide = f.shape === "wide";
  const m = new Map(scene.concepts.map((c) => [c.id, f.mastery(c)]));
  const lit = f.lit ?? countLit(m.values());

  // ---- sky
  ctx.save();
  ctx.fillStyle = rgba(pl.bg, 1);
  ctx.fillRect(0, 0, w, h);

  // ---- where the dial goes: above the words, or beside them
  const pad = wide ? { l: 670, r: 130, t: 96, b: 92 } : { l: 128, r: 128, t: 110, b: 380 };
  const room = { x: pad.l, y: pad.t, w: w - pad.l - pad.r, h: h - pad.t - pad.b };
  const stretch = wide ? 1.12 : 1;
  const b = pictureBounds(layout, stretch);
  const k = Math.min(room.w / Math.max(0.01, b.x1 - b.x0), room.h / Math.max(0.01, b.y1 - b.y0));
  const ox = room.x + room.w / 2 - ((b.x0 + b.x1) / 2) * k;
  const oy = room.y + room.h / 2 - ((b.y0 + b.y1) / 2) * k;
  const at = new Map(layout.nodes.map((n) => [n.concept.id, { x: ox + n.x * stretch * k, y: oy + n.y * k }]));

  const share = scene.concepts.length ? lit / scene.concepts.length : 0;
  const dawn = ctx.createRadialGradient(ox, oy, 0, ox, oy, k * 1.15);
  dawn.addColorStop(0, rgba(temperature(pl, 0.55), (night ? 0.05 : 0.04) + 0.14 * share));
  dawn.addColorStop(1, rgba(temperature(pl, 0.55), 0));
  ctx.fillStyle = dawn;
  ctx.fillRect(0, 0, w, h);
  if (night)
    for (const d of scene.dust) {
      ctx.fillStyle = rgba(pl.textSoft, d.a);
      ctx.beginPath();
      ctx.arc(d.x * w, d.y * h, d.r, 0, Math.PI * 2);
      ctx.fill();
    }

  // ---- links
  ctx.lineCap = "round";
  for (const e of scene.edges) {
    const p = at.get(e.source);
    const q = at.get(e.target);
    if (!p || !q) continue;
    const mp = m.get(e.source)!;
    const mq = m.get(e.target)!;
    const low = Math.min(mp, mq);
    if (e.edge_type === "PREREQUISITE_OF" || e.edge_type === "PART_OF") {
      const g = ctx.createLinearGradient(p.x, p.y, q.x, q.y);
      g.addColorStop(0, rgba(temperature(pl, mp), 0.16 + 0.6 * low));
      g.addColorStop(1, rgba(temperature(pl, mq), 0.1 + 0.5 * low));
      ctx.setLineDash([]);
      ctx.strokeStyle = g;
      ctx.lineWidth = 1.2 + 1.8 * low;
    } else {
      ctx.setLineDash([2, 7]);
      ctx.strokeStyle = rgba(pl.textSoft, night ? 0.16 : 0.24);
      ctx.lineWidth = 1.1;
    }
    ctx.beginPath();
    ctx.moveTo(p.x, p.y);
    ctx.lineTo(q.x, q.y);
    ctx.stroke();
  }
  ctx.setLineDash([]);

  // ---- light, then the ideas themselves
  const core = (c: ConceptNode) => 4 + 4.6 * c.importance;
  if (night) ctx.globalCompositeOperation = "lighter";
  for (const c of scene.concepts) {
    const p = at.get(c.id)!;
    const v = m.get(c.id)!;
    const flare = f.flare?.get(c.id) ?? 0;
    const r = ((night ? 14 + 40 * v : 12 + 24 * v) * (0.6 + 0.4 * c.importance)) * (1 + flare * 1.3);
    const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, r);
    g.addColorStop(0, rgba(temperature(pl, v), Math.min(1, (night ? 0.55 : 0.22) * v * v + flare * 0.5)));
    g.addColorStop(1, rgba(temperature(pl, v), 0));
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalCompositeOperation = "source-over";
  for (const c of scene.concepts) {
    const p = at.get(c.id)!;
    const v = m.get(c.id)!;
    const col = temperature(pl, v);
    ctx.beginPath();
    ctx.arc(p.x, p.y, core(c), 0, Math.PI * 2);
    if (night || v >= 0.3) {
      ctx.fillStyle = rgba(col, night ? 0.4 + 0.6 * Math.max(v, 0.2) : 0.35 + 0.65 * v);
      ctx.fill();
      if (night && v > 0.6) {
        ctx.fillStyle = rgba(pl.text, Math.min(1, 0.85 * (v - 0.6) * 2.5));
        ctx.beginPath();
        ctx.arc(p.x, p.y, core(c) * 0.45, 0, Math.PI * 2);
        ctx.fill();
      }
    } else {
      ctx.fillStyle = rgba(pl.bg, 1);
      ctx.fill();
      ctx.strokeStyle = rgba(col, 0.75);
      ctx.lineWidth = 2;
      ctx.stroke();
    }
  }

  // ---- names: each subject at its place on the dial, then the ideas that matter most
  const taken: Box[] = scene.concepts.map((c) => {
    const p = at.get(c.id)!;
    const r = core(c) + 2;
    return { x0: p.x - r, y0: p.y - r, x1: p.x + r, y1: p.y + r };
  });
  // In the wide shape the words have a column of their own on the left.
  const edge = wide ? 540 : 30;
  ctx.textBaseline = "middle";
  ctx.textAlign = "center";
  ctx.font = `italic 400 25px ${SERIF}`;
  ctx.fillStyle = rgba(pl.textSoft, night ? 0.75 : 0.95);
  for (const s of layout.sectors) {
    const a = (s.start + s.end) / 2;
    const half = ctx.measureText(s.label).width / 2;
    const x = Math.min(w - half - 30, Math.max(edge + half, ox + Math.cos(a) * (k * stretch + 62)));
    const y = oy + Math.sin(a) * (k + 56);
    ctx.fillText(s.label, x, y);
    taken.push({ x0: x - half - 6, y0: y - 16, x1: x + half + 6, y1: y + 16 });
  }
  ctx.font = `520 19px ${UI}`;
  ctx.lineJoin = "round";
  let names = 14;
  for (const c of [...scene.concepts].sort((x, y) => y.importance + m.get(y.id)! - x.importance - m.get(x.id)!)) {
    if (names <= 0) break;
    const v = m.get(c.id)!;
    if (v < 0.45) continue;
    const p = at.get(c.id)!;
    const tw = ctx.measureText(c.name).width;
    const off = core(c) + 9;
    const right = p.x >= ox;
    const spots: [number, number][] = [
      [right ? p.x + off : p.x - off - tw, p.y],
      [right ? p.x - off - tw : p.x + off, p.y],
      [p.x - tw / 2, p.y - off - 10],
      [p.x - tw / 2, p.y + off + 10],
    ];
    for (const [x, y] of spots) {
      const box = { x0: x - 3, y0: y - 12, x1: x + tw + 3, y1: y + 12 };
      if (box.x0 < edge - 10 || box.x1 > w - 20 || taken.some((t) => hits(t, box))) continue;
      taken.push(box);
      names--;
      ctx.textAlign = "left";
      ctx.strokeStyle = rgba(pl.bg, 0.92);
      ctx.lineWidth = 5;
      ctx.strokeText(c.name, x, y);
      ctx.fillStyle = rgba(pl.text, 0.6 + 0.35 * v);
      ctx.fillText(c.name, x, y);
      break;
    }
  }

  // ---- words
  const [count, rest] = pictureTitle(lit, scene.concepts.length, f.subject);
  const left = wide ? 84 : 76;
  const base = wide ? h / 2 + 34 : h - 176;
  const big = wide ? 104 : 118;
  const small = wide ? 44 : 52;
  ctx.textAlign = "left";
  ctx.textBaseline = "alphabetic";
  const who = f.name?.trim();
  if (who) {
    ctx.fillStyle = rgba(pl.textSoft, 1);
    ctx.font = `italic 400 34px ${SERIF}`;
    ctx.fillText(who, left, base - big - 4, wide ? 400 : w - left * 2);
  }
  ctx.fillStyle = rgba(pl.text, 1);
  ctx.font = `420 ${big}px ${SERIF}`;
  ctx.fillText(count, left - 4, base, wide ? 420 : w - left * 2);
  ctx.font = `420 ${small}px ${SERIF}`;
  ctx.fillText(rest, left, base + small + 14, wide ? 420 : w - left * 2);

  // ---- foot: when, and what made it
  const foot = h - 58;
  ctx.fillStyle = rgba(pl.textSoft, 0.95);
  ctx.font = `500 22px ${UI}`;
  ctx.fillText(f.caption, left, wide ? foot - 30 : foot);
  ctx.textAlign = wide ? "left" : "right";
  ctx.font = `500 17px ${UI}`;
  ctx.fillStyle = rgba(pl.textSoft, 0.8);
  ctx.fillText(HOME, wide ? left : w - left, foot);
  // The mark: top left when wide, over the address when tall.
  ctx.font = `480 32px ${SERIF}`;
  ctx.fillStyle = rgba(pl.text, 0.95);
  const markX = wide ? left - 10 : w - left - ctx.measureText("Lumen").width - 62;
  const markY = wide ? 102 : foot - 32;
  ctx.fillText("Lumen", wide ? markX + 62 : w - left, markY);
  ctx.translate(markX, markY - 35);
  ctx.scale(1.45, 1.45);
  const glow = ctx.createRadialGradient(17, 17, 0, 17, 17, 16);
  glow.addColorStop(0, rgba(temperature(pl, 0.85), 0.9));
  glow.addColorStop(0.45, rgba(temperature(pl, 0.45), 0.35));
  glow.addColorStop(1, rgba(temperature(pl, 0.1), 0));
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(17, 17, 16, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = night ? rgba(pl.text, 1) : rgba(pl.bg, 1);
  ctx.lineWidth = 1.8;
  ctx.stroke(new Path2D(FILAMENT));
  ctx.restore();
}

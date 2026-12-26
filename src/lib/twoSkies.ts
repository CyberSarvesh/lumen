// Two maps drawn as one sky. Each star is split: the left half is you, the
// right half is your friend, each as bright as that person's understanding.
import type { ConceptNode } from "../types/lumen";
import { LIT } from "./graphMath";
import { layoutConcepts, readPalette, rgba, temperature, type Layout, type Palette } from "./light";
import type { Comparison, TwoIdea } from "./study";

export interface TwoScene {
  at: Layout;
  ideas: Map<string, TwoIdea>;
  edges: Comparison["edges"];
  palette: Palette;
}

export function twoScene(c: Comparison): TwoScene {
  const nodes = c.ideas.map((i) => ({ id: i.id, name: i.name, subject: i.subject, importance: i.importance, mastery: 0 }) as ConceptNode);
  return { at: layoutConcepts(nodes, c.edges), ideas: new Map(c.ideas.map((i) => [i.id, i])), edges: c.edges, palette: readPalette() };
}

export interface Spot {
  id: string;
  x: number;
  y: number;
  r: number;
}

interface Look {
  /** Where to draw, in the canvas's own units. */
  box: { x: number; y: number; w: number; h: number };
  /** Bigger for a picture seen from further away. */
  size: number;
  /** Only these stay bright; null: all of them. */
  keep: ReadonlySet<string> | null;
  /** Named and ringed. */
  chosen: string | null;
  /** Ideas to name if there is room, first ones first. */
  names: string[];
}

const UI = '"Instrument Sans Variable", system-ui, sans-serif';
const SERIF = '"Newsreader Variable", Georgia, serif';

/** Draws the sky and says where each star is, for the pointer. */
export function drawTwoSkies(ctx: CanvasRenderingContext2D, s: TwoScene, look: Look): Spot[] {
  const { palette: pl } = s;
  const { box, size } = look;
  const night = pl.night;
  const edge = 34 * size;
  // Fill the box with what is there, subject names and all: a dial is rarely even.
  const rims = s.at.sectors.map((sec) => (sec.start + sec.end) / 2).map((a) => ({ x: Math.cos(a), y: Math.sin(a) }));
  const [xs, ys] = [[...s.at.nodes, ...rims].map((n) => n.x), [...s.at.nodes, ...rims].map((n) => n.y)];
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const rx = (box.w - edge * 3.6) / Math.max(0.2, x1 - x0);
  const ry = (box.h - edge * 2) / Math.max(0.2, y1 - y0);
  const ox = box.x + box.w / 2 - ((x0 + x1) / 2) * rx;
  const oy = box.y + box.h / 2 - ((y0 + y1) / 2) * ry;
  const spots = s.at.nodes.map((n) => ({
    id: n.concept.id,
    x: ox + n.x * rx,
    y: oy + n.y * ry,
    r: (4.6 + 3 * n.concept.importance) * size,
  }));
  const at = new Map(spots.map((p) => [p.id, p]));
  const seen = (id: string) => !look.keep || look.keep.has(id) || id === look.chosen;

  ctx.save();
  ctx.lineCap = "round";
  for (const e of s.edges) {
    const [p, q] = [at.get(e.source), at.get(e.target)];
    if (!p || !q) continue;
    const near = look.chosen === e.source || look.chosen === e.target;
    const strong = near ? 0.6 : seen(e.source) && seen(e.target) ? 0.2 : 0.06;
    ctx.setLineDash(e.edge_type === "PREREQUISITE_OF" || e.edge_type === "PART_OF" ? [] : [2 * size, 6 * size]);
    ctx.strokeStyle = rgba(pl.textSoft, strong);
    ctx.lineWidth = (near ? 1.6 : 1) * size;
    ctx.beginPath();
    ctx.moveTo(p.x, p.y);
    ctx.lineTo(q.x, q.y);
    ctx.stroke();
  }
  ctx.setLineDash([]);

  const half = (p: Spot, r: number, left: boolean) => {
    ctx.beginPath();
    ctx.arc(p.x, p.y, r, left ? Math.PI / 2 : -Math.PI / 2, left ? -Math.PI / 2 : Math.PI / 2);
    ctx.closePath();
  };
  for (const p of spots) {
    const i = s.ideas.get(p.id)!;
    ctx.globalAlpha = seen(p.id) ? 1 : 0.16;
    for (const [v, left] of [[i.mine, true], [i.theirs, false]] as const) {
      if (v === null || v < 0.3) continue;
      const far = p.r * (night ? 2 + 2.4 * v : 1.6 + 1.2 * v);
      // Each half's light leans to its own side, with no hard edge between them.
      const cx = p.x + (left ? -1 : 1) * p.r * 1.1;
      const g = ctx.createRadialGradient(cx, p.y, 0, cx, p.y, far);
      g.addColorStop(0, rgba(temperature(pl, v), (night ? 0.6 : 0.3) * v * v));
      g.addColorStop(1, rgba(temperature(pl, v), 0));
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(cx, p.y, far, 0, Math.PI * 2);
      ctx.fill();
    }
    // A solid disc first, so links don't show through a dark half.
    ctx.fillStyle = rgba(pl.bg, 1);
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.r + 1.5 * size, 0, Math.PI * 2);
    ctx.fill();
    for (const [v, left] of [[i.mine, true], [i.theirs, false]] as const) {
      half(p, p.r, left);
      if (v !== null && v >= LIT) {
        ctx.fillStyle = rgba(temperature(pl, v), 1);
        ctx.fill();
      } else if (v !== null) {
        ctx.fillStyle = rgba(temperature(pl, v), 0.12 + 0.5 * v);
        ctx.fill();
      }
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, left ? Math.PI / 2 : -Math.PI / 2, left ? -Math.PI / 2 : Math.PI / 2);
      // Dashed: not on that map, or not in that file.
      ctx.setLineDash(v === null ? [1.6 * size, 2.6 * size] : []);
      ctx.strokeStyle = v !== null && v >= LIT ? rgba(temperature(pl, v), 1) : rgba(pl.textSoft, v === null ? 0.5 : 0.7);
      ctx.lineWidth = 1.1 * size;
      ctx.stroke();
      ctx.setLineDash([]);
    }
    // The seam, so two halves of the same brightness still read as two.
    ctx.strokeStyle = rgba(pl.bg, 1);
    ctx.lineWidth = 1.6 * size;
    ctx.beginPath();
    ctx.moveTo(p.x, p.y - p.r - size);
    ctx.lineTo(p.x, p.y + p.r + size);
    ctx.stroke();
    if (p.id === look.chosen) {
      ctx.strokeStyle = rgba(pl.accent, 1);
      ctx.lineWidth = 1.6 * size;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r + 5 * size, 0, Math.PI * 2);
      ctx.stroke();
    }
  }
  ctx.globalAlpha = 1;

  // ---- names, where they fit
  type Box = [number, number, number, number];
  const taken: Box[] = spots.map((p) => [p.x - p.r - 2, p.y - p.r - 2, p.x + p.r + 2, p.y + p.r + 2]);
  const free = (b: Box) => b[0] > box.x + 4 && b[2] < box.x + box.w - 4 && b[1] > box.y && b[3] < box.y + box.h && !taken.some((t) => b[0] < t[2] && b[2] > t[0] && b[1] < t[3] && b[3] > t[1]);
  ctx.textBaseline = "middle";
  ctx.lineJoin = "round";
  const write = (text: string, x: number, y: number, ink: string) => {
    ctx.strokeStyle = rgba(pl.bg, 0.92);
    ctx.lineWidth = 4 * size;
    ctx.strokeText(text, x, y);
    ctx.fillStyle = ink;
    ctx.fillText(text, x, y);
  };
  const place = (id: string, must: boolean) => {
    const p = at.get(id);
    if (!p) return;
    const text = s.ideas.get(id)!.name;
    const w = ctx.measureText(text).width;
    const off = p.r + 8 * size;
    const spotsFor: [number, number][] = [[p.x + off, p.y], [p.x - off - w, p.y], [p.x - w / 2, p.y - off - 7 * size], [p.x - w / 2, p.y + off + 7 * size]];
    const box4 = ([x, y]: [number, number]): Box => [x - 3, y - 8 * size, x + w + 3, y + 8 * size];
    const inside = Math.min(Math.max(p.x - w / 2, box.x + 6), box.x + box.w - w - 6);
    const found = spotsFor.find((q) => free(box4(q))) ?? (must ? ([inside, p.y - off - 7 * size] as [number, number]) : null);
    if (!found) return;
    taken.push(box4(found));
    write(text, found[0], found[1], rgba(pl.text, must ? 1 : 0.85));
  };
  ctx.textAlign = "left";
  if (look.chosen) {
    ctx.font = `620 ${13.5 * size}px ${UI}`;
    place(look.chosen, true);
  }
  ctx.font = `italic 400 ${15 * size}px ${SERIF}`;
  for (const sec of s.at.sectors) {
    const a = (sec.start + sec.end) / 2;
    const w = ctx.measureText(sec.label).width;
    const x = Math.min(box.x + box.w - w - 8, Math.max(box.x + 8, ox + Math.cos(a) * (rx + 30 * size) - w / 2));
    const y = Math.min(box.y + box.h - 10 * size, Math.max(box.y + 12 * size, oy + Math.sin(a) * (ry + 24 * size)));
    taken.push([x - 4, y - 10 * size, x + w + 4, y + 10 * size]);
    write(sec.label, x, y, rgba(pl.textSoft, 0.9));
  }
  ctx.font = `500 ${12 * size}px ${UI}`;
  for (const id of look.names) if (id !== look.chosen && seen(id)) place(id, false);
  ctx.restore();
  return spots;
}

export const PICTURE = { w: 1600, h: 1200 };

/** The two skies as a picture to send, with what the halves mean. */
export function drawTwoPicture(ctx: CanvasRenderingContext2D, s: TwoScene, o: { title: string; line: string; left: string; right: string; names: string[] }) {
  const { w, h } = PICTURE;
  const pl = s.palette;
  ctx.fillStyle = rgba(pl.bg, 1);
  ctx.fillRect(0, 0, w, h);
  drawTwoSkies(ctx, s, { box: { x: 40, y: 190, w: w - 80, h: h - 290 }, size: 1.9, keep: null, chosen: null, names: o.names });
  ctx.textBaseline = "alphabetic";
  ctx.textAlign = "left";
  ctx.fillStyle = rgba(pl.text, 1);
  ctx.font = `420 72px ${SERIF}`;
  ctx.fillText(o.title, 70, 112, w - 140);
  ctx.fillStyle = rgba(pl.textSoft, 1);
  ctx.font = `500 27px ${UI}`;
  ctx.fillText(o.line, 72, 162, w - 140);
  ctx.font = `500 24px ${UI}`;
  ctx.fillText(`Left half: ${o.left}. Right half: ${o.right}. Brighter is better understood.`, 72, h - 48, w - 620);
  ctx.textAlign = "right";
  ctx.fillText("Lumen, github.com/CyberSarvesh/lumen", w - 70, h - 48);
}

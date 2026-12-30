// A real neural network, small enough to train while you watch: two inputs (where
// a dot is), one layer of neurons, and one answer (how likely it is to be warm).
import { makeRng, type Rng } from "@/lib/rng";

export interface Dot {
  x: number; // -1 to 1
  y: number;
  /** 1 warm, 0 cool. */
  kind: 0 | 1;
}

export interface Net {
  neurons: number;
  /** Each neuron's weight for x, weight for y and bias; then one weight per neuron and a bias. */
  w: Float64Array;
  /** What Adam remembers of earlier slopes. */
  m: Float64Array;
  v: Float64Array;
  passes: number;
}

export const LAYOUTS = ["sides", "ring", "corners", "messy"] as const;
export type Layout = (typeof LAYOUTS)[number];
export const LAYOUT_NAMES: Record<Layout, string> = { sides: "Two sides", ring: "A ring", corners: "Corners", messy: "Messy" };
export const MOST_NEURONS = 12;
export const MOST_PASSES = 3000;
export const MOST_DOTS = 60;
const SEEN = 30;
const UNSEEN = 200;
/** In "messy", the share of dots with the other colour. */
const MISTAKES = 0.15;
const RATE = 0.03;

const RULE: Record<Layout, (x: number, y: number) => boolean> = {
  sides: (x, y) => y > 0.6 * x,
  ring: (x, y) => Math.hypot(x, y) < 0.55,
  corners: (x, y) => x * y > 0,
  messy: (x, y) => y > 0.6 * x,
};

function draw(layout: Layout, n: number, rng: Rng): Dot[] {
  const dots: Dot[] = [];
  while (dots.length < n) {
    const [x, y] = [rng() * 1.9 - 0.95, rng() * 1.9 - 0.95];
    // A little room between the colours, except where they are meant to mix.
    const near = [0.06, -0.06].some((d) => RULE[layout](x + d, y) !== RULE[layout](x, y) || RULE[layout](x, y + d) !== RULE[layout](x, y));
    if (layout !== "messy" && near) continue;
    const flip = layout === "messy" && rng() < MISTAKES;
    dots.push({ x, y, kind: RULE[layout](x, y) !== flip ? 1 : 0 });
  }
  return dots;
}

/** The dots it learns from, and others made the same way that it never learns from. */
export function dotsFor(layout: Layout): { seen: Dot[]; unseen: Dot[] } {
  const rng = makeRng(SEEDS[layout]);
  return { seen: draw(layout, SEEN, rng), unseen: draw(layout, UNSEEN, rng) };
}
const SEEDS: Record<Layout, number> = { sides: 1, ring: 2, corners: 3, messy: 4 };

const inputs = (neurons: number) => neurons || 2;

export function newNet(neurons: number): Net {
  const rng = makeRng(11);
  const size = neurons * 3 + inputs(neurons) + 1;
  const w = Float64Array.from({ length: size }, () => rng() * 2 - 1);
  for (let i = 0; i < neurons * 3; i++) w[i] *= 2;
  return { neurons, w, m: new Float64Array(size), v: new Float64Array(size), passes: 0 };
}

/** How likely it thinks a dot here is to be warm, 0 to 1. With no neurons it can only weigh x against y. */
export function guess({ neurons: h, w }: Net, x: number, y: number): number {
  let sum = w[w.length - 1];
  if (!h) sum += w[0] * x + w[1] * y;
  else for (let j = 0; j < h; j++) sum += w[3 * h + j] * Math.tanh(w[3 * j] * x + w[3 * j + 1] * y + w[3 * j + 2]);
  return 1 / (1 + Math.exp(-sum));
}

/** Learn from every dot, `passes` times over. Returns a new network. */
export function learn(net: Net, dots: Dot[], passes: number): Net {
  if (!dots.length) return net;
  const { neurons: h } = net;
  const [w, m, v] = [net.w.slice(), net.m.slice(), net.v.slice()];
  const g = new Float64Array(w.length);
  const a = new Float64Array(h);
  let t = net.passes;
  for (let n = 0; n < passes && t < MOST_PASSES; n++) {
    t++;
    g.fill(0);
    for (const d of dots) {
      let sum = w[w.length - 1];
      if (!h) sum += w[0] * d.x + w[1] * d.y;
      for (let j = 0; j < h; j++) {
        a[j] = Math.tanh(w[3 * j] * d.x + w[3 * j + 1] * d.y + w[3 * j + 2]);
        sum += w[3 * h + j] * a[j];
      }
      const off = (1 / (1 + Math.exp(-sum)) - d.kind) / dots.length;
      g[w.length - 1] += off;
      if (!h) {
        g[0] += off * d.x;
        g[1] += off * d.y;
      }
      // Backpropagation: how much of the mistake was each neuron's doing.
      for (let j = 0; j < h; j++) {
        g[3 * h + j] += off * a[j];
        const back = off * w[3 * h + j] * (1 - a[j] * a[j]);
        g[3 * j] += back * d.x;
        g[3 * j + 1] += back * d.y;
        g[3 * j + 2] += back;
      }
    }
    const [fixM, fixV] = [1 - 0.9 ** t, 1 - 0.999 ** t];
    for (let i = 0; i < w.length; i++) {
      m[i] = 0.9 * m[i] + 0.1 * g[i];
      v[i] = 0.999 * v[i] + 0.001 * g[i] * g[i];
      w[i] -= (RATE * (m[i] / fixM)) / (Math.sqrt(v[i] / fixV) + 1e-8);
    }
  }
  return { neurons: h, w, m, v, passes: t };
}

/** The share of these dots it gets wrong. */
export const wrong = (net: Net, dots: Dot[]): number => (dots.length ? dots.filter((d) => (guess(net, d.x, d.y) >= 0.5 ? 1 : 0) !== d.kind).length / dots.length : 0);

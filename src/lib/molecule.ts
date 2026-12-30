// The shape of a molecule, worked out from its electrons: the pairs round each
// atom keep as far apart as they can, and pairs not used in a bond push a little
// harder. Good enough to see why water is bent and carbon dioxide isn't; a real
// shape also depends on things this leaves out.
import { makeRng } from "./rng";
import { countAtoms, ELEMENTS, formula, parseSmiles, type Molecule } from "./smiles";
import { add, cross, dot, size, unit, type V3 } from "./space";

type Loose = Record<string, unknown>;

export interface MoleculeSpec {
  type: "molecule";
  title?: string;
  name: string;
  smiles: string;
  formula: string;
  built: Built;
}

export interface Built extends Molecule {
  at: V3[];
  /** Where pairs not used in a bond point, by atom. */
  lone: V3[][];
  /** For a molecule round one atom: that atom, and what its shape is called. */
  centre: { atom: number; shape: string; angles: number[] } | null;
}

/** Common names, for when the tutor gives only that. Each is tested against its formula. */
export const KNOWN: Record<string, [string, string]> = {
  water: ["O", "H2O"], ammonia: ["N", "NH3"], methane: ["C", "CH4"], "carbon dioxide": ["O=C=O", "CO2"], "carbon monoxide": ["[C-]#[O+]", "CO"],
  oxygen: ["O=O", "O2"], nitrogen: ["N#N", "N2"], hydrogen: ["[H][H]", "H2"], chlorine: ["ClCl", "Cl2"], ozone: ["[O-][O+]=O", "O3"],
  "hydrogen chloride": ["Cl", "HCl"], "hydrogen fluoride": ["F", "HF"], "hydrogen sulfide": ["S", "H2S"], "hydrogen peroxide": ["OO", "H2O2"], "hydrogen cyanide": ["C#N", "HCN"],
  "sulfur dioxide": ["O=S=O", "SO2"], "sulfur trioxide": ["O=S(=O)=O", "SO3"], "sulfuric acid": ["OS(=O)(=O)O", "H2SO4"], "nitric acid": ["O[N+](=O)[O-]", "HNO3"], "phosphoric acid": ["OP(=O)(O)O", "H3PO4"], "carbonic acid": ["OC(=O)O", "H2CO3"],
  ethane: ["CC", "C2H6"], ethene: ["C=C", "C2H4"], ethylene: ["C=C", "C2H4"], ethyne: ["C#C", "C2H2"], acetylene: ["C#C", "C2H2"], propane: ["CCC", "C3H8"], butane: ["CCCC", "C4H10"], cyclohexane: ["C1CCCCC1", "C6H12"], benzene: ["c1ccccc1", "C6H6"], toluene: ["Cc1ccccc1", "C7H8"],
  methanol: ["CO", "CH4O"], ethanol: ["CCO", "C2H6O"], glycerol: ["OCC(O)CO", "C3H8O3"], acetone: ["CC(=O)C", "C3H6O"], formaldehyde: ["C=O", "CH2O"], "acetic acid": ["CC(=O)O", "C2H4O2"], "formic acid": ["C(=O)O", "CH2O2"],
  urea: ["NC(=O)N", "CH4N2O"], glucose: ["OCC1OC(O)C(O)C(O)C1O", "C6H12O6"], caffeine: ["Cn1cnc2c1c(=O)n(C)c(=O)n2C", "C8H10N4O2"], aspirin: ["CC(=O)Oc1ccccc1C(=O)O", "C9H8O4"], glycine: ["NCC(=O)O", "C2H5NO2"], alanine: ["CC(N)C(=O)O", "C3H7NO2"],
  "boron trifluoride": ["FB(F)F", "BF3"], "phosphorus pentachloride": ["ClP(Cl)(Cl)(Cl)Cl", "PCl5"], "sulfur hexafluoride": ["FS(F)(F)(F)(F)F", "SF6"], "xenon tetrafluoride": ["F[Xe](F)(F)F", "XeF4"], chloroform: ["ClC(Cl)Cl", "CHCl3"], "carbon tetrachloride": ["ClC(Cl)(Cl)Cl", "CCl4"],
  adenine: ["Nc1ncnc2[nH]cnc12", "C5H5N5"], ammonium: ["[NH4+]", "NH4+"], hydronium: ["[OH3+]", "H3O+"], nitrate: ["[O-][N+](=O)[O-]", "NO3-"], carbonate: ["[O-]C(=O)[O-]", "CO3 2-"], sulfate: ["[O-]S(=O)(=O)[O-]", "SO4 2-"],
};
const SALTS = /^(table salt|salt|sodium chloride|nacl|magnesium oxide|mgo|calcium chloride|cacl2|potassium chloride|kcl|sodium hydroxide|naoh)$/;

const DEG = Math.PI / 180;
const S3 = Math.sqrt(3) / 2;
const TETRA: V3[] = ([[1, 1, 1], [1, -1, -1], [-1, 1, -1], [-1, -1, 1]] as V3[]).map(unit);
/** Where pairs go round an atom, by how many there are. For five, the two on the axis come first. */
const PLACES: Record<number, V3[]> = {
  1: [[0, 0, 1]],
  2: [[0, 0, 1], [0, 0, -1]],
  3: [[1, 0, 0], [-0.5, S3, 0], [-0.5, -S3, 0]],
  4: TETRA,
  5: [[0, 0, 1], [0, 0, -1], [1, 0, 0], [-0.5, S3, 0], [-0.5, -S3, 0]],
  6: [[0, 0, 1], [0, 0, -1], [1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0]],
};

interface Around {
  near: { atom: number; order: number }[];
  lone: number;
  /** Bonds and lone pairs together. */
  pairs: number;
}

function around(m: Molecule): Around[] {
  const near = m.atoms.map((_, k) => m.bonds.filter((b) => b.a === k || b.b === k).map((b) => ({ atom: b.a === k ? b.b : b.a, order: b.order })));
  return m.atoms.map((a, k) => {
    const bonded = near[k].reduce((n, b) => n + b.order, 0);
    const spare = ELEMENTS[a.el].outer - a.charge - bonded;
    let lone = a.el === "H" ? 0 : Math.max(0, Math.floor(spare / 2 + 0.26));
    // In a ring like pyrrole's, the nitrogen's pair joins the ring.
    if (a.aromatic && (near[k].length === 3 || a.el === "C")) lone = 0;
    if (a.aromatic && near[k].length === 2 && a.el !== "C") lone = a.el === "N" || a.el === "P" ? 1 : 1;
    let pairs = near[k].length + lone;
    // Next to a double bond, a nitrogen's pair spreads into it and the atom lies flat.
    if (a.el === "N" && pairs === 4 && lone === 1 && near[k].some((n) => m.atoms[n.atom].aromatic || (m.atoms[n.atom].el === "C" && near[n.atom].some((x) => x.order === 2)))) pairs = 3;
    return { near: near[k], lone, pairs: Math.max(1, Math.min(6, pairs)) };
  });
}

/** The angle between two neighbours, in degrees, where lone pairs have squeezed it. */
function squeezed(m: Molecule, k: number, r: Around): number | null {
  const { el } = m.atoms[k];
  const hydrides = r.near.every((n) => m.atoms[n.atom].el === "H");
  if (r.pairs === 4 && r.lone > 0) {
    if (ELEMENTS[el].row > 2) return hydrides ? 92.5 : 101;
    return r.lone === 1 ? 107 : r.near.length === 2 && hydrides ? 104.5 : 108;
  }
  if (r.pairs === 3 && r.lone === 1 && r.near.length === 2) return m.atoms[k].aromatic ? 118 : 118;
  return null;
}

const SHAPES: Record<string, string> = {
  "2,0": "linear", "3,0": "flat triangle", "2,1": "bent", "4,0": "tetrahedral", "3,1": "low pyramid", "2,2": "bent",
  "5,0": "trigonal bipyramid", "4,1": "seesaw", "3,2": "T-shaped", "2,3": "linear", "6,0": "octahedral", "5,1": "square pyramid", "4,2": "flat square",
};

const length = (m: Molecule, a: number, b: number, order: number) =>
  (ELEMENTS[m.atoms[a].el].radius + ELEMENTS[m.atoms[b].el].radius) * (order >= 3 ? 0.79 : order >= 2 ? 0.87 : order > 1 ? 0.915 : 1);

/** Which places the lone pairs take, and which are left for the bonds. */
function places(r: Around): { bonds: V3[]; lone: V3[] } {
  const all = PLACES[r.pairs];
  // Lone pairs want room: round the middle of five, and opposite each other in six.
  const order = r.pairs === 5 ? [2, 3, 4, 0, 1] : r.pairs === 6 ? [0, 1, 2, 3, 4, 5] : all.map((_, i) => all.length - 1 - i);
  const inPlane = r.pairs < r.near.length + r.lone; // a spread-out pair takes no place
  const taken = order.slice(0, inPlane ? 0 : r.lone);
  return { bonds: all.filter((_, i) => !taken.includes(i)), lone: taken.map((i) => all[i]) };
}

/** Turn so that `from` points along `to`, applied to `p`. */
function swing(p: V3, from: V3, to: V3): V3 {
  const axis = cross(from, to);
  const s = size(axis);
  const c = dot(from, to);
  if (s < 1e-9) {
    if (c > 0) return p;
    const any = unit(cross(from, Math.abs(from[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0]));
    return spin(p, any, Math.PI);
  }
  return spin(p, unit(axis), Math.atan2(s, c));
}
function spin(p: V3, axis: V3, a: number): V3 {
  const [c, s] = [Math.cos(a), Math.sin(a)];
  return add(add([p[0] * c, p[1] * c, p[2] * c], cross(axis, p), s), axis, dot(axis, p) * (1 - c));
}

const third = (a: number, b: number, deg: number) => Math.sqrt(a * a + b * b - 2 * a * b * Math.cos(deg * DEG));

export function build(m: Molecule): Built {
  const env = around(m);
  const n = m.atoms.length;
  const slot = env.map(places);
  const at: (V3 | null)[] = Array(n).fill(null);
  const rng = makeRng(3);
  // Grow it outwards from the busiest atom, each neighbour in its place.
  const first = env.reduce((best, r, k) => (r.near.length > env[best].near.length ? k : best), 0);
  at[first] = [0, 0, 0];
  const queue: { atom: number; from: number }[] = [{ atom: first, from: -1 }];
  /** Where each atom's neighbours were meant to be, for the angles between them. */
  const dirs = new Map<number, Map<number, V3>>();
  while (queue.length) {
    const { atom, from } = queue.shift()!;
    const r = env[atom];
    // Double bonds take the roomier places; the rest as they come.
    const nb = [...r.near].sort((x, y) => (x.atom === from ? -1 : y.atom === from ? 1 : y.order - x.order));
    const spots = slot[atom].bonds;
    const back = from >= 0 ? unit(add(at[from]!, at[atom]!, -1)) : null;
    const twist = from >= 0 ? rng() * 2 * Math.PI : 0;
    const mine = new Map<number, V3>();
    nb.forEach((x, i) => {
      let d = spots[Math.min(i, spots.length - 1)] ?? [0, 0, 1];
      if (back) d = spin(swing(d, spots[0], back), back, twist);
      mine.set(x.atom, d);
      if (at[x.atom] === null) {
        const wobble: V3 = [rng() * 0.02, rng() * 0.02, rng() * 0.02];
        at[x.atom] = add(add(at[atom]!, d, length(m, atom, x.atom, x.order)), wobble);
        queue.push({ atom: x.atom, from: atom });
      }
    });
    dirs.set(atom, mine);
  }
  if (at.some((p) => p === null)) throw new Error("These atoms aren't all joined together");
  const grown = at as V3[];

  // Then let it settle: bond lengths and angles first, everything else kept apart.
  type Tie = { a: number; b: number; d: number };
  const ties: Tie[] = m.bonds.map((b) => ({ a: b.a, b: b.b, d: length(m, b.a, b.b, b.order) }));
  const joined = new Set(ties.map((t) => `${Math.min(t.a, t.b)},${Math.max(t.a, t.b)}`));
  const small = smallRings(m);
  for (let k = 0; k < n; k++) {
    const r = env[k];
    const tight = squeezed(m, k, r);
    for (let i = 0; i < r.near.length; i++)
      for (let j = i + 1; j < r.near.length; j++) {
        const [x, y] = [r.near[i], r.near[j]];
        const key = `${Math.min(x.atom, y.atom)},${Math.max(x.atom, y.atom)}`;
        if (joined.has(key)) continue;
        joined.add(key);
        const d1 = dirs.get(k)!.get(x.atom)!;
        const d2 = dirs.get(k)!.get(y.atom)!;
        const ring = small.get(k)?.get(key);
        // A ring of three, four or five sets its own angles.
        const deg = ring ? 180 - 360 / ring : (tight ?? Math.acos(Math.max(-1, Math.min(1, dot(d1, d2)))) / DEG);
        ties.push({ a: x.atom, b: y.atom, d: third(length(m, k, x.atom, x.order), length(m, k, y.atom, y.order), deg) });
      }
  }
  // What has to lie flat: both ends of a double bond, and round an aromatic atom.
  const flats: number[][] = [];
  for (const b of m.bonds) {
    if (b.order !== 2 && b.order !== 1.5) continue;
    if (env[b.a].pairs !== 3 || env[b.b].pairs !== 3) continue;
    flats.push([...new Set([b.a, b.b, ...env[b.a].near.map((x) => x.atom), ...env[b.b].near.map((x) => x.atom)])]);
  }
  for (let k = 0; k < n; k++) if (env[k].pairs === 3 && env[k].near.length === 3) flats.push([k, ...env[k].near.map((x) => x.atom)]);

  const settle = (start: V3[]): { pos: V3[]; off: number } => {
    const pos = start.map((p) => [...p] as V3);
    const ROUNDS = n <= 2 ? 1 : 600;
    for (let step = 0; step < ROUNDS; step++) {
      const cool = 1 - step / ROUNDS;
      for (let a = 0; a < n; a++)
        for (let b = a + 1; b < n; b++) {
          if (joined.has(`${a},${b}`)) continue;
          const gap = add(pos[b], pos[a], -1);
          const d = size(gap) || 1e-6;
          const keep = m.atoms[a].el === "H" && m.atoms[b].el === "H" ? 2.3 : 2.75;
          if (d < keep) {
            const k = ((keep - d) / d) * 0.06 * cool;
            pos[a] = add(pos[a], gap, -k);
            pos[b] = add(pos[b], gap, k);
          }
        }
      if (step % 2 === 0) for (const g of flats) flatten(pos, g, 0.6);
      for (const t of ties) {
        const gap = add(pos[t.b], pos[t.a], -1);
        const d = size(gap) || 1e-6;
        const k = ((d - t.d) / d) * 0.5;
        pos[t.a] = add(pos[t.a], gap, k);
        pos[t.b] = add(pos[t.b], gap, -k);
      }
    }
    return { pos, off: Math.max(0, ...ties.map((t) => Math.abs(size(add(pos[t.b], pos[t.a], -1)) - t.d))) };
  };
  // A chain grown outwards is nearly right already. A ring grown so can tangle where
  // it closes, so it starts from an open layout instead: every atom as far from every
  // other as the bonds between them suggest. The best of a few is kept.
  let best = settle(grown);
  if (m.bonds.length >= n) {
    const hops = steps(m);
    for (let go = 0; go < 6 && (go === 0 || best.off > 0.12); go++) {
      const open: V3[] = grown.map(() => [rng() * 6 - 3, rng() * 6 - 3, rng() * 6 - 3]);
      for (let i = 0; i < 160; i++)
        for (let a = 0; a < n; a++)
          for (let b = a + 1; b < n; b++) {
            const gap = add(open[b], open[a], -1);
            const d = size(gap) || 1e-6;
            const k = ((d - 1.4 * hops[a][b] ** 0.88) / d) * (0.35 / hops[a][b]);
            open[a] = add(open[a], gap, k);
            open[b] = add(open[b], gap, -k);
          }
      const tried = settle(open);
      if (go === 0 || tried.off < best.off) best = tried;
    }
  }
  const pos = best.pos;
  const mid = pos.reduce<V3>((s, p) => add(s, p, 1 / n), [0, 0, 0]);
  const final = pos.map((p) => add(p, mid, -1));

  const lone = env.map((r, k) => lonePairs(r, slot[k].lone.length, final[k], r.near.map((x) => unit(add(final[x.atom], final[k], -1)))));
  const inner = m.atoms.map((_, k) => k).filter((k) => env[k].near.length > 1);
  let centre: Built["centre"] = null;
  if (inner.length === 1) {
    const k = inner[0];
    const shape = SHAPES[`${env[k].near.length},${slot[k].lone.length}`];
    const d = env[k].near.map((x) => unit(add(final[x.atom], final[k], -1)));
    const all = d.flatMap((x, i) => d.slice(i + 1).map((y) => Math.acos(Math.max(-1, Math.min(1, dot(x, y)))) / DEG)).sort((x, y) => x - y);
    // Angles that are the same but for a hair count once.
    const angles = all.filter((x, i) => i === 0 || x - all[i - 1] > 3).map((x) => (x > 177 ? 180 : Math.round(x * 2) / 2));
    if (shape) centre = { atom: k, shape, angles };
  }
  return { ...m, at: final, lone, centre };
}

/** Lone pairs point away from the bonds, and from each other. */
function lonePairs(r: Around, count: number, _at: V3, bonds: V3[]): V3[] {
  if (count === 0) return [];
  const away = bonds.reduce<V3>((s, b) => add(s, b, -1), [0, 0, 0]);
  if (count === 1) return [unit(size(away) > 0.05 ? away : cross(bonds[0] ?? [1, 0, 0], Math.abs((bonds[0] ?? [1, 0, 0])[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0]))];
  if (bonds.length === 1) {
    // Spread evenly round the far side of the one bond.
    const axis = unit(away);
    const side = unit(cross(axis, Math.abs(axis[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0]));
    const lean = count === 2 ? 60 : 70.5;
    return Array.from({ length: count }, (_, i) => add([axis[0] * Math.cos(lean * DEG), axis[1] * Math.cos(lean * DEG), axis[2] * Math.cos(lean * DEG)] as V3, spin(side, axis, (2 * Math.PI * i) / count), Math.sin(lean * DEG)));
  }
  const across = unit(cross(bonds[0], bonds[1]));
  if (count === 2 && size(away) > 0.05) {
    const out = unit(away);
    // Two bonds leave a pair each side of their plane; three leave them in it.
    const up = r.near.length === 2 ? across : unit(cross(out, across));
    return [add([out[0] * 0.55, out[1] * 0.55, out[2] * 0.55], up, 0.83), add([out[0] * 0.55, out[1] * 0.55, out[2] * 0.55], up, -0.83)].map(unit);
  }
  if (count === 2) return [across, [-across[0], -across[1], -across[2]]];
  const axis = unit(bonds[0]);
  const side = unit(cross(axis, Math.abs(axis[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0]));
  return Array.from({ length: count }, (_, i) => spin(side, axis, (2 * Math.PI * i) / count));
}

/** Bring some atoms towards the plane that fits them best. */
function flatten(pos: V3[], group: number[], k: number) {
  if (group.length < 4) return;
  const mid = group.reduce<V3>((s, i) => add(s, pos[i], 1 / group.length), [0, 0, 0]);
  const d = group.map((i) => add(pos[i], mid, -1));
  // The direction they spread along least, by turning away from the two they spread along most.
  const pull = (v: V3): V3 => d.reduce<V3>((s, q) => add(s, q, dot(q, v)), [0, 0, 0]);
  let a: V3 = unit(d.reduce((best, q) => (size(q) > size(best) ? q : best)));
  for (let i = 0; i < 6; i++) a = unit(pull(a));
  let b: V3 = unit(add(d.reduce((best, q) => (size(cross(q, a)) > size(cross(best, a)) ? q : best)), a, 0));
  b = unit(add(b, a, -dot(b, a)));
  for (let i = 0; i < 6; i++) {
    b = pull(b);
    b = unit(add(b, a, -dot(b, a)));
  }
  const normal = unit(cross(a, b));
  group.forEach((i, j) => {
    pos[i] = add(pos[i], normal, -k * dot(d[j], normal));
  });
}

/** How many bonds lie between each two atoms. */
function steps(m: Molecule): number[][] {
  const near = m.atoms.map((_, k) => m.bonds.filter((b) => b.a === k || b.b === k).map((b) => (b.a === k ? b.b : b.a)));
  return near.map((_, from) => {
    const d = Array<number>(near.length).fill(Infinity);
    d[from] = 0;
    for (let edge = [from]; edge.length; )
      edge = edge.flatMap((k) =>
        near[k].filter((x) => {
          if (d[x] !== Infinity) return false;
          d[x] = d[k] + 1;
          return true;
        })
      );
    return d;
  });
}

/** For each atom in a ring of 3 to 5, how big the ring is through each pair of its neighbours. */
function smallRings(m: Molecule): Map<number, Map<string, number>> {
  const near = m.atoms.map((_, k) => m.bonds.filter((b) => b.a === k || b.b === k).map((b) => (b.a === k ? b.b : b.a)));
  const out = new Map<number, Map<string, number>>();
  for (let k = 0; k < near.length; k++)
    for (const x of near[k])
      for (const y of near[k]) {
        if (x >= y) continue;
        // The shortest way from x to y without going through k.
        let edge = [x];
        const seen = new Set([k, x]);
        for (let far = 1; far <= 3 && edge.length; far++) {
          const next = edge.flatMap((q) => near[q]).filter((q) => !seen.has(q));
          next.forEach((q) => seen.add(q));
          if (next.includes(y)) {
            if (!out.has(k)) out.set(k, new Map());
            out.get(k)!.set(`${x},${y}`, far + 2);
            break;
          }
          edge = next;
        }
      }
  return out;
}

export interface Polarity {
  /** Points to the end with more of the electrons. */
  dir: V3;
  size: number;
}
/** Which end the electrons lean to. Only for a small neutral molecule round one atom, where it can be judged simply. */
export function polarity(b: Built): Polarity | null {
  if (b.atoms.some((a) => a.charge !== 0) || !(b.centre || b.atoms.length === 2)) return null;
  if (new Set(b.atoms.map((a) => a.el)).size === 1 && b.atoms.length > 2) return null;
  let sum: V3 = [0, 0, 0];
  for (const { a, b: c } of b.bonds) {
    const lean = ELEMENTS[b.atoms[c].el].pull - ELEMENTS[b.atoms[a].el].pull;
    sum = add(sum, unit(add(b.at[c], b.at[a], -1)), lean);
  }
  const s = size(sum);
  // The bonds cancel, but electrons not in a bond can still pull one way, as in PH3.
  if (s < 0.1 && b.centre && size(b.lone[b.centre.atom].reduce<V3>((t, l) => add(t, l), [0, 0, 0])) > 0.1) return null;
  return { dir: s > 1e-6 ? unit(sum) : [0, 0, 1], size: s < 0.03 ? 0 : s };
}

/** Shapes already worked out: a reply is read again each time more of it arrives. */
const settled = new Map<string, Built>();

export function normalizeMolecule(raw: Loose, title?: string): MoleculeSpec {
  const text = (v: unknown) => (typeof v === "string" ? v.trim() : "");
  const name = text(raw.name ?? raw.molecule ?? raw.label);
  const known = KNOWN[name.toLowerCase()];
  if (SALTS.test(name.toLowerCase()) || SALTS.test(text(raw.formula).toLowerCase())) throw new Error(`${name || text(raw.formula)} isn't made of molecules: it is a crystal of charged ions, so there is no single molecule to draw`);
  const smiles = text(raw.smiles ?? raw.SMILES) || known?.[0];
  if (!smiles) throw new Error('A molecule needs "smiles", its one-line notation: "O" is water, "CCO" is ethanol, "c1ccccc1" is benzene');
  const m = parseSmiles(smiles);
  if (m.atoms.length > 60) throw new Error("This molecule is too big to draw well here (the most is 60 atoms)");
  const is = formula(m);
  // The tutor says which molecule it means, too: a slip in the notation then shows.
  for (const said of [text(raw.formula), known?.[1] ?? ""]) {
    if (!said) continue;
    const want = countAtoms(said);
    const got = countAtoms(is)!;
    if (want && (want.size !== got.size || [...want].some(([e, k]) => got.get(e) !== k))) throw new Error(`The SMILES "${smiles}" is ${is}, but ${name || "this molecule"} is ${said}. Check the SMILES`);
  }
  // Written the way it was given, once checked: people write NH3, not H3N.
  const shown = text(raw.formula) && countAtoms(text(raw.formula)) ? text(raw.formula) : (known?.[1] ?? is);
  let built = settled.get(smiles);
  if (!built) {
    built = build(m);
    if (settled.size > 40) settled.clear();
    settled.set(smiles, built);
  }
  return { type: "molecule", title, name, smiles, formula: shown, built };
}

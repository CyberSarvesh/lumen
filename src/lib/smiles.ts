// SMILES, the usual way to write a molecule on one line: "O" is water, "CCO"
// ethanol, "c1ccccc1" benzene. This reads the everyday part of it: ordinary
// atoms, charges, single to triple bonds, branches and rings. Which hand a
// molecule has (@, / and \) is left out, and so are metals and isotopes.

export interface Atom {
  el: string;
  charge: number;
  aromatic: boolean;
  /** Hydrogens given in brackets; null: as many as it takes. */
  h: number | null;
}
export interface Bond {
  a: number;
  b: number;
  /** 1, 2, 3, or 1.5 round an aromatic ring. */
  order: number;
}
export interface Molecule {
  atoms: Atom[];
  bonds: Bond[];
  /** It said which way round something is (@, / or \), which isn't drawn. */
  handed: boolean;
}

/** Outer electrons, and the number of bonds each usually makes. */
export const ELEMENTS: Record<string, { name: string; outer: number; bonds: number[]; row: number; pull: number; radius: number }> = {
  H: { name: "hydrogen", outer: 1, bonds: [1], row: 1, pull: 2.2, radius: 0.31 },
  B: { name: "boron", outer: 3, bonds: [3], row: 2, pull: 2.04, radius: 0.84 },
  C: { name: "carbon", outer: 4, bonds: [4], row: 2, pull: 2.55, radius: 0.76 },
  N: { name: "nitrogen", outer: 5, bonds: [3], row: 2, pull: 3.04, radius: 0.71 },
  O: { name: "oxygen", outer: 6, bonds: [2], row: 2, pull: 3.44, radius: 0.66 },
  F: { name: "fluorine", outer: 7, bonds: [1], row: 2, pull: 3.98, radius: 0.57 },
  Si: { name: "silicon", outer: 4, bonds: [4], row: 3, pull: 1.9, radius: 1.11 },
  P: { name: "phosphorus", outer: 5, bonds: [3, 5], row: 3, pull: 2.19, radius: 1.07 },
  S: { name: "sulfur", outer: 6, bonds: [2, 4, 6], row: 3, pull: 2.58, radius: 1.05 },
  Cl: { name: "chlorine", outer: 7, bonds: [1, 3, 5, 7], row: 3, pull: 3.16, radius: 1.02 },
  Br: { name: "bromine", outer: 7, bonds: [1, 3, 5, 7], row: 4, pull: 2.96, radius: 1.2 },
  I: { name: "iodine", outer: 7, bonds: [1, 3, 5, 7], row: 5, pull: 2.66, radius: 1.39 },
  Xe: { name: "xenon", outer: 8, bonds: [0, 2, 4, 6], row: 5, pull: 2.6, radius: 1.4 },
};
const PLAIN = /^(Cl|Br|B|C|N|O|P|S|F|I|b|c|n|o|p|s)/;
const ORDER: Record<string, number> = { "-": 1, "=": 2, "#": 3, ":": 1.5 };

/** Hydrogens written out as atoms of their own. */
export function parseSmiles(input: string): Molecule {
  const s = input.trim();
  if (!s || s.length > 200) throw new Error("A molecule needs its SMILES, such as \"O\" for water or \"CCO\" for ethanol");
  if (s.includes(".")) throw new Error("This is more than one particle (a salt or a mixture). A molecule drawing shows one molecule, held together by shared electrons");
  const atoms: Atom[] = [];
  const bonds: Bond[] = [];
  const branch: number[] = [];
  const open = new Map<string, { at: number; order: number | null }>();
  let last = -1;
  let order: number | null = null;
  let i = 0;
  const bad = (what: string) => new Error(`Can't read the SMILES "${input}": ${what}`);

  const join = (a: number, b: number, given: number | null) => {
    if (a === b || bonds.some((x) => (x.a === a && x.b === b) || (x.a === b && x.b === a))) throw bad("two atoms are joined twice");
    bonds.push({ a, b, order: given ?? (atoms[a].aromatic && atoms[b].aromatic ? 1.5 : 1) });
  };
  const put = (a: Atom) => {
    atoms.push(a);
    if (last >= 0) join(last, atoms.length - 1, order);
    last = atoms.length - 1;
    order = null;
  };

  while (i < s.length) {
    const c = s[i];
    const plain = s.slice(i).match(PLAIN);
    if (c === "[") {
      const m = s.slice(i).match(/^\[(\d*)([A-Z][a-z]?|[bcnops])(@{0,2})(H\d*)?([+-]\d*|\++|-+)?\]/);
      if (!m) throw bad(`the part in brackets at letter ${i + 1}`);
      const el = m[2][0].toUpperCase() + m[2].slice(1);
      if (!ELEMENTS[el]) throw bad(`${el} isn't one of the elements this can draw (${Object.keys(ELEMENTS).join(", ")})`);
      const q = m[5] ?? "";
      const charge = q === "" ? 0 : /\d/.test(q) ? Number(q) : (q[0] === "-" ? -1 : 1) * q.length;
      put({ el, charge, aromatic: m[2][0] !== m[2][0].toUpperCase(), h: m[4] ? Number(m[4].slice(1) || 1) : 0 });
      i += m[0].length;
    } else if (plain) {
      const el = plain[0][0].toUpperCase() + plain[0].slice(1);
      put({ el, charge: 0, aromatic: plain[0] !== el, h: null });
      i += plain[0].length;
    } else if (c in ORDER) {
      order = ORDER[c];
      i++;
    } else if (c === "/" || c === "\\") {
      i++;
    } else if (c === "(") {
      if (last < 0) throw bad("a branch with nothing to hang on");
      branch.push(last);
      i++;
    } else if (c === ")") {
      if (branch.length === 0) throw bad("a bracket closes that never opened");
      last = branch.pop()!;
      i++;
    } else if (/[0-9%]/.test(c)) {
      const m = s.slice(i).match(/^(%\d\d|\d)/);
      if (!m || last < 0) throw bad(`the ring number at letter ${i + 1}`);
      const from = open.get(m[0]);
      if (from) {
        join(from.at, last, order ?? from.order);
        open.delete(m[0]);
      } else open.set(m[0], { at: last, order });
      order = null;
      i += m[0].length;
    } else throw bad(`"${c}" at letter ${i + 1}`);
  }
  if (branch.length) throw bad("a bracket is never closed");
  if (open.size) throw bad("a ring is never closed");
  if (atoms.length > 30) throw new Error("This molecule is too big to draw well here (the most is 30 atoms besides hydrogen)");

  // The hydrogens that go without saying.
  const heavy = atoms.length;
  for (let k = 0; k < heavy; k++) {
    const a = atoms[k];
    const used = bonds.filter((b) => b.a === k || b.b === k);
    const total = used.reduce((n, b) => n + b.order, 0);
    // An atom in an aromatic ring takes one hydrogen if it is a carbon with room.
    // (It may also carry a double bond outward, as in caffeine, so its bonds aren't summed.)
    if (a.h === null && a.aromatic) a.h = a.el === "C" && used.length < 3 ? 1 : 0;
    const sum = Math.round(total + 1e-9);
    if (a.h === null) {
      const room = ELEMENTS[a.el].bonds.find((n) => n >= sum);
      if (room === undefined) throw bad(`${ELEMENTS[a.el].name} can't make ${sum} bonds`);
      a.h = room - sum;
    }
    for (let n = 0; n < a.h; n++) {
      atoms.push({ el: "H", charge: 0, aromatic: false, h: 0 });
      bonds.push({ a: k, b: atoms.length - 1, order: 1 });
    }
  }
  // Every electron has to be somewhere.
  for (let k = 0; k < atoms.length; k++) {
    if (atoms[k].aromatic) continue;
    const bonded = bonds.filter((b) => b.a === k || b.b === k).reduce((n, b) => n + b.order, 0);
    const { outer, row, name } = ELEMENTS[atoms[k].el];
    if (row <= 2 && bonded > 4.5) throw bad(`${name} can't make ${bonded} bonds`);
    if (outer - atoms[k].charge < Math.floor(bonded) - 0.01) throw bad(`${name} doesn't have the electrons for ${bonded} bonds`);
    if ((outer - atoms[k].charge - bonded) % 2 !== 0) throw new Error(`This leaves ${name} with an electron that has no partner, as in NO₂. The simple rule this drawing uses for shapes doesn't cover that, so it isn't drawn`);
  }
  return { atoms, bonds, handed: /[@/\\]/.test(s) };
}

/** "C2H6O": carbon, hydrogen, then the rest by the alphabet; with its charge. */
export function formula(m: Molecule): string {
  const n = new Map<string, number>();
  for (const a of m.atoms) n.set(a.el, (n.get(a.el) ?? 0) + 1);
  const rest = [...n.keys()].filter((e) => e !== "C" && !(e === "H" && n.has("C"))).sort();
  const q = m.atoms.reduce((s, a) => s + a.charge, 0);
  return [...(n.has("C") ? ["C", "H"] : []), ...rest].filter((e) => n.has(e)).map((e) => e + (n.get(e)! > 1 ? n.get(e) : "")).join("") + (q ? `${Math.abs(q) > 1 ? ` ${Math.abs(q)}` : ""}${q > 0 ? "+" : "-"}` : "");
}

/** The same atoms, however a formula is written: "CH3CH2OH" and "C2H6O". */
export function countAtoms(text: string): Map<string, number> | null {
  const s = text
    .replace(/[₀-₉]/g, (d) => String(d.charCodeAt(0) - 0x2080))
    .replace(/\\ce\{|[{}$_]/g, "")
    .trim()
    // The charge: set apart ("SO4 2-", "SO4^2-"), run together ("SO42-") or a bare sign ("NH4+").
    .replace(/[\s^]+\d*[+-]$|(?<=\d)\d[+-]$|[+-]$/, "")
    .replace(/\s/g, "");
  const read = (from: number): [Map<string, number>, number] | null => {
    const n = new Map<string, number>();
    let i = from;
    while (i < s.length && s[i] !== ")") {
      let part: Map<string, number>;
      if (s[i] === "(") {
        const inner = read(i + 1);
        if (!inner || s[inner[1]] !== ")") return null;
        [part, i] = [inner[0], inner[1] + 1];
      } else {
        const m = s.slice(i).match(/^[A-Z][a-z]?/);
        if (!m) return null;
        part = new Map([[m[0], 1]]);
        i += m[0].length;
      }
      const times = s.slice(i).match(/^\d+/);
      if (times) i += times[0].length;
      for (const [e, k] of part) n.set(e, (n.get(e) ?? 0) + k * (times ? Number(times[0]) : 1));
    }
    return [n, i];
  };
  const r = read(0);
  return r && r[1] === s.length && r[0].size ? r[0] : null;
}

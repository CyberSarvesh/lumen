import { describe, expect, it } from "vitest";
import { build, KNOWN, normalizeMolecule, polarity, type Built } from "../molecule";
import { countAtoms, formula, parseSmiles } from "../smiles";
import { add, cross, dot, size, unit, type V3 } from "../space";
import { normalize } from "../visual";

const made = (smiles: string) => build(parseSmiles(smiles));
const gap = (b: Built, i: number, j: number) => size(add(b.at[i], b.at[j], -1));
const angle = (b: Built, i: number, k: number, j: number) => (Math.acos(dot(unit(add(b.at[i], b.at[k], -1)), unit(add(b.at[j], b.at[k], -1)))) * 180) / Math.PI;
/** How far the furthest of these atoms is from lying in one plane. */
const bump = (b: Built, ids: number[]) => {
  const d = ids.map((i) => add(b.at[i], b.at[ids[0]], -1));
  let n: V3 = [0, 0, 0];
  for (const p of d) for (const q of d) if (size(cross(p, q)) > size(n)) n = cross(p, q);
  return Math.max(...d.map((p) => Math.abs(dot(p, unit(n)))));
};
const elements = (b: Built, el: string) => b.atoms.flatMap((a, i) => (a.el === el ? [i] : []));

describe("reading SMILES", () => {
  it("adds the hydrogens that go without saying", () => {
    for (const [s, f] of [["O", "H2O"], ["CCO", "C2H6O"], ["c1ccccc1", "C6H6"], ["C#N", "CHN"], ["CC(=O)O", "C2H4O2"], ["[NH4+]", "H4N+"], ["c1ccncc1", "C5H5N"], ["c1cc[nH]c1", "C4H5N"], ["c1ccc2ccccc2c1", "C10H8"], ["C[C@H](N)C(=O)O", "C3H7NO2"], ["F/C=C/F", "C2H2F2"]])
      expect(formula(parseSmiles(s))).toBe(f);
  });

  it("says what is wrong", () => {
    for (const s of ["", "C(", "C1CC", "C)", "CXq", "C(C)(C)(C)(C)C", "[Na+].[Cl-]", "[Fe]", "FC(F)(F)(F)F"]) expect(() => parseSmiles(s), s).toThrow();
  });

  it("refuses an electron without a partner, and says so when it leaves out which way round", () => {
    for (const s of ["O=[N]=O", "[O-][N+]=O", "[N]=O", "[CH3]"]) expect(() => parseSmiles(s), s).toThrow("no partner");
    expect(["C/C=C/C", "C/C=C\\C", "C[C@H](N)C(=O)O"].map((s) => parseSmiles(s).handed)).toEqual([true, true, true]);
    expect(parseSmiles("CC=CC").handed).toBe(false);
  });

  it("counts atoms however a formula is written", () => {
    expect(countAtoms("CH3CH2OH")).toEqual(new Map([["C", 2], ["H", 6], ["O", 1]]));
    expect(countAtoms("Ca(OH)2")).toEqual(new Map([["Ca", 1], ["O", 2], ["H", 2]]));
    expect(countAtoms("SO4 2-")).toEqual(new Map([["S", 1], ["O", 4]]));
    expect(countAtoms("H₂O")).toEqual(countAtoms("H2O"));
    expect(countAtoms("water")).toBeNull();
  });
});

describe("every molecule known by name", () => {
  it.each(Object.entries(KNOWN))("%s has its own formula, and holds together", (name, [smiles]) => {
    const s = normalizeMolecule({ name });
    expect(s.smiles).toBe(smiles);
    const b = s.built;
    for (const { a, b: c } of b.bonds) {
      expect(gap(b, a, c)).toBeGreaterThan(0.6);
      expect(gap(b, a, c)).toBeLessThan(2.4);
    }
    // Nothing on top of anything else.
    for (let i = 0; i < b.atoms.length; i++) for (let j = i + 1; j < b.atoms.length; j++) if (!b.bonds.some((x) => (x.a === i && x.b === j) || (x.a === j && x.b === i))) expect(gap(b, i, j)).toBeGreaterThan(1.25);
  });
});

describe("shapes", () => {
  it.each([
    ["water", "O", "bent", [104.5]],
    ["ammonia", "N", "low pyramid", [107]],
    ["methane", "C", "tetrahedral", [109.5]],
    ["carbon dioxide", "O=C=O", "linear", [180]],
    ["ozone", "[O-][O+]=O", "bent", [118]],
    ["boron trifluoride", "FB(F)F", "flat triangle", [120]],
    ["sulfur dioxide", "O=S=O", "bent", [118]],
    ["sulfur hexafluoride", "FS(F)(F)(F)(F)F", "octahedral", [90, 180]],
    ["phosphorus pentachloride", "ClP(Cl)(Cl)(Cl)Cl", "trigonal bipyramid", [90, 120, 180]],
    ["xenon tetrafluoride", "F[Xe](F)(F)F", "flat square", [90, 180]],
    ["hydrogen sulfide", "S", "bent", [92.5]],
    ["hydrogen cyanide", "C#N", "linear", [180]],
    ["formaldehyde", "C=O", "flat triangle", [120]],
  ] as const)("%s", (_n, smiles, shape, angles) => {
    const { centre } = made(smiles);
    expect(centre!.shape).toBe(shape);
    expect(centre!.angles).toHaveLength(angles.length);
    angles.forEach((a, i) => expect(Math.abs(centre!.angles[i] - a)).toBeLessThanOrEqual(1));
  });

  it("keeps ethene and benzene flat", () => {
    const ethene = made("C=C");
    expect(bump(ethene, ethene.at.map((_, i) => i))).toBeLessThan(0.05);
    expect(gap(ethene, 0, 1)).toBeLessThan(1.4);
    const benzene = made("c1ccccc1");
    expect(bump(benzene, benzene.at.map((_, i) => i))).toBeLessThan(0.08);
    const c = elements(benzene, "C");
    const sides = benzene.bonds.filter((x) => x.a < 6 && x.b < 6).map((x) => gap(benzene, x.a, x.b));
    expect(sides).toHaveLength(6);
    expect(Math.max(...sides) - Math.min(...sides)).toBeLessThan(0.02);
    expect(sides[0]).toBeCloseTo(1.39, 1);
    expect(angle(benzene, c[0], c[1], c[2])).toBeCloseTo(120, 0);
  });

  it("puckers cyclohexane, and lays caffeine's rings flat", () => {
    const ring = made("C1CCCCC1");
    const c = elements(ring, "C");
    expect(bump(ring, c)).toBeGreaterThan(0.25);
    for (let i = 0; i < 6; i++) expect(Math.abs(angle(ring, c[i], c[(i + 1) % 6], c[(i + 2) % 6]) - 110)).toBeLessThan(6);
    const caffeine = normalizeMolecule({ name: "caffeine" }).built;
    expect(bump(caffeine, caffeine.atoms.flatMap((a, i) => (a.aromatic ? [i] : [])))).toBeLessThan(0.25);
  });

  it("comes out the same every time", () => {
    expect(made("CCO").at).toEqual(made("CCO").at);
  });

  it("points lone pairs away from the bonds", () => {
    for (const [s, n] of [["O", 2], ["N", 1], ["F", 3], ["S", 2]] as const) {
      const b = made(s);
      expect(b.lone[0]).toHaveLength(n);
      for (const l of b.lone[0]) for (const x of b.bonds) expect(dot(l, unit(add(b.at[x.b], b.at[0], -1)))).toBeLessThan(0.2);
    }
  });
});

describe("which way the electrons lean", () => {
  it("knows polar from not", () => {
    for (const s of ["O=C=O", "C", "F[Xe]F", "FB(F)F", "FS(F)(F)(F)(F)F", "ClC(Cl)(Cl)Cl", "F[Xe](F)(F)F", "N#N"]) expect(polarity(made(s))!.size, s).toBe(0);
    for (const s of ["O", "N", "Cl", "F", "O=S=O", "ClC(Cl)Cl", "C=O"]) expect(polarity(made(s))!.size, s).toBeGreaterThan(0.3);
    // In water, towards the oxygen.
    const w = made("O");
    expect(dot(polarity(w)!.dir, unit(add(w.at[0], w.at[1], -1)))).toBeGreaterThan(0);
  });

  it("doesn't judge what it can't", () => {
    for (const s of ["P", "CCO", "[O-][O+]=O", "[NH4+]", "[C-]#[O+]"]) expect(polarity(made(s)), s).toBeNull();
  });
});

describe("as a drawing", () => {
  it("is read, and catches a slip", () => {
    expect(normalize({ type: "molecule", smiles: "CCO", formula: "C2H5OH", name: "ethanol" })).toMatchObject({ ok: true, spec: { formula: "C2H5OH" } });
    expect(normalize({ smiles: "O" })).toMatchObject({ ok: true });
    expect(normalize({ type: "molecule", smiles: "CO", formula: "C2H6O" })).toMatchObject({ ok: false, error: expect.stringContaining("Check the SMILES") });
    expect(normalize({ type: "molecule", name: "table salt" })).toMatchObject({ ok: false, error: expect.stringContaining("ions") });
    expect(normalize({ type: "molecule", name: "unobtainium" })).toMatchObject({ ok: false });
  });
});

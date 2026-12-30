import { describe, expect, it } from "vitest";
import { apply, det, eigen, IDENTITY, partly, readMatrix, times, type M2 } from "../matrix";
import { normalize } from "../visual";

const near = (a: M2, b: M2) => a.flat().forEach((v, i) => expect(v).toBeCloseTo(b.flat()[i], 9));

describe("matrices on the plane", () => {
  it("reads rows as rows: the columns are where the basis lands", () => {
    const m = readMatrix([[1, 2], [3, 4]])!;
    expect(apply(m, [1, 0])).toEqual([1, 3]);
    expect(apply(m, [0, 1])).toEqual([2, 4]);
    expect(readMatrix([1, 2, 3, 4])).toEqual(m);
    expect(readMatrix([[1, 2, 3], [4, 5, 6]])).toBeNull();
  });

  it("does the right-hand one first", () => {
    const [turn, stretch]: M2[] = [[[0, -1], [1, 0]], [[2, 0], [0, 1]]];
    expect(apply(times(turn, stretch), [1, 0])).toEqual(apply(turn, apply(stretch, [1, 0])));
    expect(times(turn, stretch)).not.toEqual(times(stretch, turn));
  });

  it("goes all the way, and never through a point on a half turn", () => {
    for (const m of [[[-1, 0], [0, -1]], [[0, -1], [1, 0]], [[2, 1], [1, 2]], [[1, 1], [0, 1]], [[0, 1], [1, 0]], [[1, 2], [2, 4]]] as M2[]) {
      near(partly(m, 0), IDENTITY);
      near(partly(m, 1), m);
      near(partly(m, 1 - 1e-12), m);
    }
    for (let t = 0; t <= 1; t += 0.1) expect(det(partly([[-1, 0], [0, -1]], t))).toBeCloseTo(1, 9);
  });

  it("finds the directions that keep their line", () => {
    for (const m of [[[2, 1], [1, 2]], [[1, 1], [0, 1]], [[3, 0], [0, 1]], [[1, 0], [1, 1]], [[1, 2], [2, 4]], [[0, 1], [1, 0]], [[4, 1], [2, 3]]] as M2[]) {
      const e = eigen(m);
      if (e.kind !== "some") throw new Error("expected some");
      for (const { value, dir } of e.pairs) {
        expect(Math.hypot(...dir)).toBeCloseTo(1, 9);
        apply(m, dir).forEach((v, i) => expect(v).toBeCloseTo(value * dir[i], 6));
      }
    }
    const sym = eigen([[2, 1], [1, 2]]);
    expect(sym.kind === "some" && sym.pairs.map((p) => p.value)).toEqual([3, 1]);
    // A shear has one, a turn none, and plain scaling has them all.
    const shear = eigen([[1, 1], [0, 1]]);
    expect(shear.kind === "some" && shear.pairs).toEqual([{ value: 1, dir: [1, 0] }]);
    expect(eigen([[0, -1], [1, 0]]).kind).toBe("none");
    expect(eigen([[2, 0], [0, 2]])).toEqual({ kind: "all", value: 2 });
  });

  it("is read as a drawing, or says what is missing", () => {
    const r = normalize({ matrix: [[2, 1], ["1", 2]], vectors: [{ x: 1, y: 1 }] });
    expect(r.ok && r.spec).toMatchObject({ type: "matrix", matrix: [[2, 1], [1, 2]], vector: [1, 1], then: null });
    expect(normalize({ type: "matrix", matrix: [[1, 0, 0], [0, 1, 0], [0, 0, 1]] })).toMatchObject({ ok: false });
    expect(normalize({ type: "matrix", matrix: [[1, 0], [0, 1]], then: "turn" })).toMatchObject({ ok: false });
  });
});

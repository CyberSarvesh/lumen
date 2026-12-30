// A 2 by 2 matrix as what it does to the plane: where the grid goes, what
// happens to areas, and which directions keep their line. Everything shown is
// worked out here; the tutor only gives the matrix.
import { num } from "./looseJson";

type Loose = Record<string, unknown>;
/** [[a, b], [c, d]], by rows: the columns are where (1, 0) and (0, 1) land. */
export type M2 = [[number, number], [number, number]];
export type V2 = [number, number];

export interface MatrixSpec {
  type: "matrix";
  title?: string;
  matrix: M2;
  /** Applied after the first one, if given. */
  then: M2 | null;
  /** A vector to follow through it. */
  vector: V2 | null;
  eigen: boolean;
}

export const IDENTITY: M2 = [[1, 0], [0, 1]];
export const apply = (m: M2, [x, y]: V2): V2 => [m[0][0] * x + m[0][1] * y, m[1][0] * x + m[1][1] * y];
/** a after b: first b, then a. */
export const times = (a: M2, b: M2): M2 => [0, 1].map((i) => [0, 1].map((j) => a[i][0] * b[0][j] + a[i][1] * b[1][j])) as M2;
export const det = (m: M2) => m[0][0] * m[1][1] - m[0][1] * m[1][0];

const BIG = 20;

export function readMatrix(v: unknown): M2 | null {
  if (!Array.isArray(v)) return null;
  const flat = (v.length === 2 ? v.flat() : v).map(num);
  if (flat.length !== 4 || flat.some((n) => n === null || Math.abs(n) > BIG)) return null;
  const [a, b, c, d] = flat as number[];
  return [[a, b], [c, d]];
}

export function normalizeMatrix(raw: Loose, title?: string): MatrixSpec {
  const given = raw.matrix ?? raw.m ?? raw.rows;
  const matrix = readMatrix(given);
  if (!matrix) throw new Error(`A matrix drawing needs "matrix": [[a, b], [c, d]], two rows of two numbers up to ${BIG}`);
  const next = raw.then ?? raw.second;
  const then = next === undefined || next === null ? null : readMatrix(next);
  if (next !== undefined && next !== null && !then) throw new Error('"then" is a second matrix, like [[0, -1], [1, 0]]');
  const first = Array.isArray(raw.vectors) ? raw.vectors[0] : raw.vector;
  const xy = Array.isArray(first) ? first : first && typeof first === "object" ? [(first as Loose).x, (first as Loose).y] : [];
  const [x, y] = [num(xy[0]), num(xy[1])];
  return { type: "matrix", title, matrix, then, vector: x !== null && y !== null ? [x, y] : null, eigen: raw.eigen === true || raw.eigenvectors === true };
}

/**
 * Part of the way from doing nothing to `m`. Turning and stretching go on side by
 * side: mixing the numbers straight would squash a half turn to a point on the way.
 * One that flips the plane has to pass through flat, and does.
 */
export function partly(m: M2, t: number): M2 {
  if (t >= 1) return m;
  const mix = (a: M2): M2 => [
    [1 + (a[0][0] - 1) * t, a[0][1] * t],
    [a[1][0] * t, 1 + (a[1][1] - 1) * t],
  ];
  if (det(m) <= 0) return mix(m);
  const turn = Math.atan2(m[1][0] - m[0][1], m[0][0] + m[1][1]);
  const rot = (a: number): M2 => [[Math.cos(a), -Math.sin(a)], [Math.sin(a), Math.cos(a)]];
  return times(rot(turn * t), mix(times(rot(-turn), m)));
}

export type Eigen =
  /** It turns every direction. */
  | { kind: "none" }
  /** It only scales: every direction keeps its line. */
  | { kind: "all"; value: number }
  | { kind: "some"; pairs: { value: number; dir: V2 }[] };

export function eigen(m: M2): Eigen {
  const [[a, b], [c, d]] = m;
  const size = Math.max(1e-9, Math.abs(a), Math.abs(b), Math.abs(c), Math.abs(d));
  const tiny = 1e-9 * size;
  if (Math.abs(b) < tiny && Math.abs(c) < tiny && Math.abs(a - d) < tiny) return { kind: "all", value: a };
  const half = (a + d) / 2;
  const under = ((a - d) / 2) ** 2 + b * c;
  if (under < -1e-12 * size * size) return { kind: "none" };
  const root = Math.sqrt(Math.max(0, under));
  const values = root < 1e-6 * size ? [half] : [half + root, half - root];
  return {
    kind: "some",
    pairs: values.map((value) => {
      // Either row of (m - value) gives a direction; take the one that isn't nothing.
      const p: V2 = Math.hypot(b, value - a) > Math.hypot(value - d, c) ? [b, value - a] : [value - d, c];
      const n = Math.hypot(...p) || 1;
      const sign = p[0] < -1e-12 || (Math.abs(p[0]) < 1e-12 && p[1] < 0) ? -1 : 1;
      return { value, dir: [(sign * p[0]) / n, (sign * p[1]) / n] as V2 };
    }),
  };
}

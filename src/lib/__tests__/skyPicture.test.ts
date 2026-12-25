import { describe, expect, it, vi } from "vitest";
import type { ConceptNode } from "../../types/lumen";
import { layoutConcepts } from "../light";
import { filmMs, filmType } from "../skyFilm";
import { countLit, drawPicture, pictureBounds, pictureTitle, type Scene } from "../skyPicture";

const idea = (id: string, subject: string, mastery: number) =>
  ({ id, name: id, subject, mastery, importance: 0.8, last_reviewed: "" }) as ConceptNode;

/** A canvas that only remembers the words written on it. */
function words(scene: Scene, frame: Parameters<typeof drawPicture>[2]) {
  vi.stubGlobal("Path2D", class {});
  const said: { text: string; x: number }[] = [];
  const ctx = new Proxy({} as Record<string, unknown>, {
    get: (own, key: string) =>
      key === "fillText"
        ? (text: string, x: number) => said.push({ text, x })
        : key === "measureText"
          ? (t: string) => ({ width: t.length * 9 })
          : key.startsWith("create")
            ? () => ({ addColorStop() {} })
            : (own[key] ?? (() => {})),
    set: (own, key: string, v) => ((own[key] = v), true),
  });
  drawPicture(ctx as unknown as CanvasRenderingContext2D, scene, frame);
  vi.unstubAllGlobals();
  return said;
}
const sceneOf = (concepts: ConceptNode[]): Scene => ({
  concepts,
  edges: [],
  layout: layoutConcepts(concepts, []),
  palette: {
    ramp: [[0, [60, 20, 10]], [1, [255, 250, 240]]],
    shadow: [0, 0, 0],
    accent: [0, 0, 0],
    text: [255, 255, 255],
    textSoft: [200, 200, 200],
    bg: [10, 10, 10],
    line: "",
    night: true,
  },
  dust: [],
});

describe("a picture of the map", () => {
  const scene = sceneOf([idea("Slope", "maths", 0.65), idea("Force", "physics", 0.9), idea("Atom", "chemistry", 0.1)]);

  it("counts an idea right on the line as lit, as the map does", () => {
    expect(countLit([0.65, 0.6499, 0.9])).toBe(2);
  });

  it("says the count it is given while the light is still easing", () => {
    const easing = { shape: "tall" as const, mastery: (c: ConceptNode) => c.mastery * 0.999, caption: "today" };
    expect(words(scene, easing).map((w) => w.text)).toContain("1 of 3");
    expect(words(scene, { ...easing, lit: 2 }).map((w) => w.text)).toContain("2 of 3");
  });

  it("puts a name on it only when there is one, and always says what made it", () => {
    const f = { shape: "wide" as const, mastery: (c: ConceptNode) => c.mastery, caption: "today" };
    const plain = words(scene, { ...f, name: "  " }).map((w) => w.text);
    expect(plain).toContain("Lumen");
    expect(plain).not.toContain("  ");
    expect(words(scene, { ...f, name: "Asha's sky" }).map((w) => w.text)).toContain("Asha's sky");
  });

  it("draws an empty map without falling over", () => {
    expect(words(sceneOf([]), { shape: "tall", mastery: () => 0, caption: "" }).map((w) => w.text)).toContain("0 of 0");
  });

  it("names the subject when it shows only one", () => {
    expect(pictureTitle(11, 14, "Physics")).toEqual(["11 of 14", "Physics ideas are lit"]);
    expect(pictureTitle(24, 78)[1]).toBe("ideas are lit");
  });

  it("frames the centre, every idea and every subject's name", () => {
    const b = pictureBounds(scene.layout, 1.12);
    for (const n of scene.layout.nodes) {
      expect(n.x * 1.12).toBeGreaterThanOrEqual(b.x0);
      expect(n.y).toBeLessThanOrEqual(b.y1);
    }
    expect(b.x0).toBeLessThanOrEqual(0);
    expect(b.y1).toBeGreaterThanOrEqual(0);
  });
});

describe("the film", () => {
  it("prefers mp4, falls back to webm, and says when neither can be written", () => {
    expect(filmType(() => true)).toContain("mp4");
    expect(filmType((t) => t.includes("webm"))).toContain("webm");
    expect(filmType(() => false)).toBeNull();
  });
  it("stays short however long the history is", () => {
    const steps = (n: number) => ({ start: new Map(), steps: Array(n).fill({ id: "a", name: "a", at: "2026-12-01", mastery: 1 }) });
    expect(filmMs(steps(78))).toBeLessThan(13_000);
    expect(filmMs(steps(3))).toBeGreaterThan(4_000);
  });
});

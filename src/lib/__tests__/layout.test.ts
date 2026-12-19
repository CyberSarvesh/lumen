import { describe, expect, it } from "vitest";
import { inArc, layoutConcepts, ringAt, spread } from "../light";
import { alongEdge, analyse, announce, relationTo } from "../graphMath";
import type { ConceptNode, GraphEdge } from "../../types/lumen";

describe("spread", () => {
  it("keeps items where they want to be when there is room", () => {
    const m = spread(
      [
        { id: "a", want: 0 },
        { id: "b", want: 1 },
      ],
      0.5
    );
    expect(m.get("a")).toBeCloseTo(0);
    expect(m.get("b")).toBeCloseTo(1);
  });

  it("pushes crowded items apart symmetrically around their wish", () => {
    const m = spread(
      [
        { id: "a", want: 0 },
        { id: "b", want: 0 },
        { id: "c", want: 0 },
      ],
      1
    );
    const v = ["a", "b", "c"].map((k) => m.get(k)!).sort((x, y) => x - y);
    expect(v[0]).toBeCloseTo(-1);
    expect(v[1]).toBeCloseTo(0);
    expect(v[2]).toBeCloseTo(1);
  });

  it("keeps order and the minimum gap", () => {
    const items = Array.from({ length: 12 }, (_, i) => ({ id: String(i), want: Math.sin(i) * 0.3 }));
    const m = spread(items, 0.1);
    const sorted = [...items].sort((a, b) => a.want - b.want).map((i) => m.get(i.id)!);
    for (let i = 1; i < sorted.length; i++) expect(sorted[i] - sorted[i - 1]).toBeGreaterThanOrEqual(0.1 - 1e-9);
  });

  it("stays inside bounds, shrinking the gap if it must", () => {
    const items = Array.from({ length: 5 }, (_, i) => ({ id: String(i), want: 10 }));
    const m = spread(items, 1, 0, 2);
    for (const v of m.values()) {
      expect(v).toBeGreaterThanOrEqual(-1e-9);
      expect(v).toBeLessThanOrEqual(2 + 1e-9);
    }
  });
});

const node = (id: string, subject: string): ConceptNode => ({
  id,
  name: id,
  subject,
  description: "",
  mastery: 0.5,
  confidence: 0.5,
  importance: 0.5,
  last_reviewed: "",
  next_review: "",
  due_for_review: false,
  unresolved_misconception_count: 0,
});
const pre = (s: string, t: string): GraphEdge => ({ id: `${s}-${t}`, source: s, target: t, edge_type: "PREREQUISITE_OF" });

describe("layoutConcepts", () => {
  const concepts = [
    node("a", "maths"),
    node("b", "maths"),
    node("c", "maths"),
    node("d", "maths"),
    node("e", "ai"),
    node("f", "physics"),
  ];
  const edges = [pre("a", "c"), pre("b", "d"), pre("c", "e"), pre("a", "f")];
  const L = layoutConcepts(concepts, edges);

  it("puts each idea one ring out from its deepest prerequisite", () => {
    expect(L.byId.get("a")!.depth).toBe(0);
    expect(L.byId.get("c")!.depth).toBe(1);
    expect(L.byId.get("e")!.depth).toBe(2);
  });

  it("has rings that grow outward and end at 1", () => {
    for (let d = 1; d < L.radii.length; d++) expect(L.radii[d]).toBeGreaterThan(L.radii[d - 1]);
    expect(L.radii[L.radii.length - 1]).toBeCloseTo(1);
  });

  it("keeps each idea inside its subject's sector", () => {
    for (const n of L.nodes) {
      const s = L.sectors.find((x) => x.subject === n.concept.subject)!;
      expect(n.angle).toBeGreaterThanOrEqual(s.start - 1e-9);
      expect(n.angle).toBeLessThanOrEqual(s.end + 1e-9);
    }
  });

  it("does not cross lines it can avoid: c sits on a's side, d on b's", () => {
    const ang = (id: string) => L.byId.get(id)!.angle;
    expect(Math.sign(ang("c") - ang("d"))).toBe(Math.sign(ang("a") - ang("b")));
  });

  it("survives a prerequisite cycle", () => {
    expect(() => layoutConcepts([node("x", "maths"), node("y", "maths")], [pre("x", "y"), pre("y", "x")])).not.toThrow();
  });
});


describe("relationTo", () => {
  const c = (id: string) => ({ id, name: id.toUpperCase(), mastery: 0.5, importance: 0.5 }) as never;
  const e = (s: string, t: string) => ({ id: `${s}-${t}`, source: s, target: t, edge_type: "PREREQUISITE_OF" });
  // a -> b -> f -> d -> e ; x apart
  const A = analyse([c("a"), c("b"), c("f"), c("d"), c("e"), c("x")], [e("a", "b"), e("b", "f"), e("f", "d"), e("d", "e")]);

  it("says where an idea sits relative to the lesson's idea", () => {
    expect(relationTo(A, "f", "f")).toBe("the idea of this lesson");
    expect(relationTo(A, "f", "b")).toBe("F rests on it");
    expect(relationTo(A, "f", "d")).toBe("it opens once F is lit");
    expect(relationTo(A, "f", "a")).toBe("beneath F, 2 steps down");
    expect(relationTo(A, "f", "e")).toBe("2 steps beyond F");
    expect(relationTo(A, "f", "x")).toBe("elsewhere on your map");
    expect(relationTo(A, "f", "a", ["a", "b", "f"])).toBe("step 1 of 3 on your way");
    expect(relationTo(A, null, "a")).toBe("on your map");
  });
});

describe("keyboard along the connections", () => {
  const c = (id: string, mastery: number, due = false) =>
    ({ id, name: id.toUpperCase(), mastery, importance: 0.5, due_for_review: due }) as never;
  const e = (s: string, t: string) => ({ id: `${s}-${t}`, source: s, target: t, edge_type: "PREREQUISITE_OF" });
  // p1, p2 -> m -> u1, u2, u3 ; u2 also needs q (unlit)
  const A = analyse(
    [c("p1", 0.9), c("p2", 0.3), c("m", 0.7, true), c("u1", 0.2), c("u2", 0.5), c("u3", 0.1), c("q", 0.1)],
    [e("p1", "m"), e("p2", "m"), e("m", "u1"), e("m", "u2"), e("q", "u2"), e("m", "u3")]
  );

  it("steps down to the weakest support, up to what's nearest ready", () => {
    expect(alongEdge(A, "m", "down")).toBe("p2");
    // u1 and u3 are ready (m is lit, their only prerequisite); u1 is brighter.
    expect(alongEdge(A, "m", "up")).toBe("u1");
    expect(alongEdge(A, "p1", "down")).toBeNull();
    expect(alongEdge(A, "u1", "up")).toBeNull();
  });

  it("says where an idea sits, for a screen reader", () => {
    const w = (m: number) => (m >= 0.65 ? "solid" : "faint");
    expect(announce(A, "m", w)).toBe("M, 70%, solid. Fading. Rests on P1 and P2. Opens U1, U2 and U3.");
    expect(announce(A, "u1", w)).toBe("U1, 20%, faint. Ready to learn. Rests on M.");
    expect(announce(A, "q", w)).toBe("Q, 10%, faint. Ready to learn. Rests on nothing: a foundation. Opens U2.");
    expect(announce(A, "nope", w)).toBe("");
  });
});

describe("ringAt", () => {
  const L = {
    radii: [0.2, 0.6, 1],
    sectors: [
      { subject: "maths", label: "Mathematics", start: -Math.PI / 2 - 0.9, end: -Math.PI / 2 + 0.9 },
      { subject: "physics", label: "Physics", start: (5 * Math.PI) / 6 - 0.9, end: (5 * Math.PI) / 6 + 0.9 },
    ],
  };
  it("finds the nearest ring within tolerance, and its sector", () => {
    // straight up is Mathematics (canvas y points down)
    expect(ringAt(L, 0, -0.61, 0.03)).toEqual({ depth: 1, subject: "maths", label: "Mathematics" });
    expect(ringAt(L, 0, -0.4, 0.03)).toBeNull();
    // physics sits across ±π: the arc test wraps
    expect(ringAt(L, -1, 0.02, 0.03)?.subject).toBe("physics");
    // in a gap between sectors: the ring, but no subject
    expect(ringAt(L, 1, 0, 0.03)).toEqual({ depth: 2, subject: null, label: null });
  });
  it("tests arcs across the seam", () => {
    expect(inArc(Math.PI - 0.1, Math.PI - 0.5, -Math.PI + 0.5)).toBe(true);
    expect(inArc(-Math.PI + 0.1, Math.PI - 0.5, -Math.PI + 0.5)).toBe(true);
    expect(inArc(0, Math.PI - 0.5, -Math.PI + 0.5)).toBe(false);
  });
});

describe("subject sectors", () => {
  const idea = (id: string, subject: string): ConceptNode =>
    ({ id, name: id, subject, mastery: 0.5, confidence: 0.5, importance: 0.5, last_reviewed: "", next_review: "", unresolved_misconception_count: 0 }) as ConceptNode;
  const centre = (s: { start: number; end: number }) => (s.start + s.end) / 2;

  it("keeps the three-subject dial as it was: maths up, AI lower right, physics lower left", () => {
    const l = layoutConcepts([idea("a", "maths"), idea("b", "physics"), idea("c", "ai")], []);
    expect(l.sectors.map((s) => s.subject)).toEqual(["maths", "ai", "physics"]);
    expect(centre(l.sectors[0])).toBeCloseTo(-Math.PI / 2);
    expect(centre(l.sectors[1])).toBeCloseTo(Math.PI / 6);
    expect(centre(l.sectors[2])).toBeCloseTo((5 * Math.PI) / 6);
  });

  it("seats biology between AI and chemistry", () => {
    const l = layoutConcepts(["maths", "physics", "chemistry", "biology", "ai"].map((s) => idea(s, s)), []);
    expect(l.sectors.map((s) => s.subject)).toEqual(["maths", "ai", "biology", "chemistry", "physics"]);
    expect(l.sectors[2].label).toBe("Biology");
  });

  it("gives chemistry its own quarter, below, between AI and physics", () => {
    const l = layoutConcepts([idea("a", "maths"), idea("b", "physics"), idea("c", "ai"), idea("d", "chemistry")], []);
    expect(l.sectors.map((s) => s.subject)).toEqual(["maths", "ai", "chemistry", "physics"]);
    expect(centre(l.sectors[2])).toBeCloseTo(Math.PI / 2);
    // Every idea lands inside its own subject's sector.
    for (const n of l.nodes) {
      const sec = l.sectors.find((s) => s.subject === n.concept.subject)!;
      expect(inArc(n.angle, sec.start, sec.end)).toBe(true);
    }
  });
});

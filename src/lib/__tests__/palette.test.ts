import { describe, expect, it } from "vitest";
import { matchScore, rankPalette, snippetOf } from "../palette";
import type { ConceptNode, VaultNote } from "../../types/lumen";

const c = (id: string, name: string, importance = 0.5) => ({ id, name, importance, mastery: 0.5, subject: "maths" }) as ConceptNode;
const n = (title: string, body = "", updated_at = "") => ({ path: `${title}.md`, title, body, links: [], tags: [], concept: null, content: body, updated_at }) as VaultNote;
const acts = [{ id: "new", label: "New note" }, { id: "map", label: "Go to your map" }];

describe("Ctrl+K palette", () => {
  it("scores starts, word starts and contains", () => {
    expect(matchScore("Chain Rule", "chain")).toBe(3);
    expect(matchScore("Chain Rule", "rule")).toBe(2);
    expect(matchScore("Local minima (saddle)", "saddle")).toBe(2);
    expect(matchScore("Chain Rule", "ain")).toBe(1);
    expect(matchScore("Chain Rule", "x")).toBe(0);
  });

  it("finds notes by title alongside ideas, idea first, then body mentions", () => {
    const rows = rankPalette("deriv", [c("derivative", "Derivative")], [n("Derivative", "slope"), n("Slope", "the derivative of a line")], acts);
    expect(rows.map((r) => r.kind)).toEqual(["concept", "note", "note"]);
    const body = rows[2] as Extract<(typeof rows)[number], { kind: "note" }>;
    expect(body.n.title).toBe("Slope");
    expect(body.snippet).toContain("derivative of a line");
  });

  it("keeps body search to three letters or more, and actions after results", () => {
    const rows = rankPalette("ne", [], [n("Slope", "a new line")], acts);
    expect(rows.map((r) => r.kind)).toEqual(["action"]);
  });

  it("with no query: actions, then key ideas, then recent notes", () => {
    const rows = rankPalette("", [c("a", "A", 0.2), c("b", "B", 0.9)], [n("Old", "", "2026-01-01"), n("New", "", "2026-12-01")], acts);
    expect(rows.map((r) => (r.kind === "concept" ? r.c.id : r.kind === "note" ? r.n.title : r.a.id))).toEqual(["new", "map", "b", "a", "New", "Old"]);
  });

  it("keeps quiet actions out until they are searched for", () => {
    const more = [...acts, { id: "nord", label: "Theme: Nord", quiet: true }];
    expect(rankPalette("", [], [], more)).toHaveLength(2);
    expect(rankPalette("nord", [], [], more).map((r) => (r.kind === "action" ? r.a.id : ""))).toEqual(["nord"]);
  });

  it("makes plain snippets", () => {
    expect(snippetOf("See **the** [[Chain Rule|chain rule]] here", "chain")).toBe("See the chain rule here");
    expect(snippetOf("x", "ch")).toBeNull();
  });
});

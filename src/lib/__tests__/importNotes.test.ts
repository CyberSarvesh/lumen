import { describe, expect, it } from "vitest";
import { counts, fillSubject, picks, startingChoices } from "../importNotes";
import type { ImportPlan, NoteStatus, PlanNote } from "../../types/lumen";

const note = (rel: string, status: NoteStatus, subject: string | null, concept_id: string | null = null): PlanNote => ({
  rel,
  title: rel,
  words: 10,
  status,
  concept_id,
  subject,
  links: 0,
});

const plan: ImportPlan = {
  folder: "f",
  too_large: 0,
  truncated: false,
  notes: [
    note("a", "new", "maths"),
    note("b", "new", null),
    note("c", "on_map", "physics", "spring"),
    note("d", "imported", null),
    note("e", "title_taken", "maths"),
  ],
};

describe("import choices", () => {
  it("ticks what is new and counts what would be added", () => {
    const c = startingChoices(plan);
    expect(picks(plan, c)).toEqual([
      { rel: "a", subject: "maths" },
      { rel: "b", subject: null },
      { rel: "c", subject: "physics" },
    ]);
    expect(counts(plan, c)).toEqual({ notes: 3, ideas: 1, unplaced: 1 });
  });

  it("fills only the chosen notes that have no subject", () => {
    const c = fillSubject(plan, startingChoices(plan), "ai");
    expect(c.a.subject).toBe("maths");
    expect(c.b.subject).toBe("ai");
    expect(c.d.subject).toBe("");
    expect(counts(plan, c)).toEqual({ notes: 3, ideas: 2, unplaced: 0 });
  });

  it("never sends a note whose title is taken", () => {
    const c = startingChoices(plan);
    c.e = { take: true, subject: "maths" };
    expect(picks(plan, c).map((p) => p.rel)).not.toContain("e");
  });
});

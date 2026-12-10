import { describe, expect, it } from "vitest";
import { keepOffer, keepRequest, noteExcerpt } from "../keep";
import type { ConceptNode, ToolChip, TutorTurn, VaultNote } from "../../types/lumen";

const focus = { id: "derivative", name: "Derivative", mastery: 0.5 } as ConceptNode;
const turn = (over: Partial<TutorTurn> = {}): TutorTurn => ({
  id: Math.random().toString(),
  role: "assistant",
  text: "",
  tools: [],
  timestamp: "",
  ...over,
});
const tool = (name: string, input: Record<string, unknown> = {}, output?: unknown): ToolChip => ({
  id: name,
  name,
  category: "workspace",
  input,
  output,
  done: true,
});
const passed = turn({
  checkCard: { id: "c", concept_id: "derivative", kind: "mcq", prompt: "?", answered: true, correct: true },
});
const note = { path: "derivative.md", title: "Derivative", concept: "derivative" } as VaultNote;

describe("keep what you learned", () => {
  it("waits for the lesson to reach an end", () => {
    expect(keepOffer([turn(), turn()], focus, [])).toBeNull();
    const wrong = turn({ checkCard: { ...passed.checkCard!, correct: false } });
    expect(keepOffer([wrong], focus, [])).toBeNull();
    const other = turn({ checkCard: { ...passed.checkCard!, concept_id: "slope" } });
    expect(keepOffer([other], focus, [])).toBeNull();
    expect(keepOffer([passed], null, [])).toBeNull();
  });

  it("offers a new note, or an update to the idea's note", () => {
    expect(keepOffer([passed], focus, [])?.kind).toBe("create");
    expect(keepOffer([turn({ tools: [tool("save_session_summary")] })], focus, [])?.kind).toBe("create");
    const o = keepOffer([passed], focus, [note]);
    expect(o).toMatchObject({ kind: "update", note: { path: "derivative.md" } });
    // A note titled after the idea counts too.
    expect(keepOffer([passed], focus, [{ ...note, concept: null }])?.kind).toBe("update");
  });

  it("says it was kept once the tutor wrote it", () => {
    const write = turn({ tools: [tool("vault_create_note", { title: "Derivative", concept_id: "derivative" }, { path: "derivative.md", title: "Derivative" })] });
    expect(keepOffer([passed, write], focus, [note])).toMatchObject({ kind: "saved", path: "derivative.md", pending: false });
    const sug = turn({ tools: [tool("vault_suggest_edit", { path: "derivative.md" })] });
    expect(keepOffer([passed, sug], focus, [note])).toMatchObject({ kind: "saved", pending: true });
  });

  it("asks the tutor to write through the reviewed vault tools", () => {
    expect(keepRequest({ kind: "create", concept: focus })).toContain("vault_create_note");
    expect(keepRequest({ kind: "update", concept: focus, note })).toContain("vault_suggest_edit");
  });
});

describe("a note at a glance", () => {
  it("reads the opening prose, links as words", () => {
    const body = "# Derivative\n\nThe slope of the [[Tangent Line]] at a point, via [[Slope|slopes]].\n\n$$\nf'(x)\n$$\n\nMore.";
    expect(noteExcerpt(body)).toBe("The slope of the Tangent Line at a point, via slopes. More.");
  });

  it("skips maths blocks that contain blank lines, lists and code", () => {
    const body = "$$\na\n\nb\n$$\n\n- a list\n\n```\ncode\n```\n\nProse at last.";
    expect(noteExcerpt(body)).toBe("Prose at last.");
  });

  it("cuts at a sentence end when it can, and says so when it can't", () => {
    const long = "First sentence is here. " + "word ".repeat(80);
    expect(noteExcerpt(long, 60)).toBe("First sentence is here.");
    expect(noteExcerpt("word ".repeat(80), 40).endsWith("…")).toBe(true);
    expect(noteExcerpt("## Only a heading")).toBe("");
  });
});

import { describe, expect, it } from "vitest";
import { normalizeCheckCard } from "../checkCard";

describe("quiz cards from the AI", () => {
  it("keeps a good card as it is", () => {
    const c = normalizeCheckCard({ id: "card-1", concept_id: "loss-function", kind: "mcq", prompt: "What is loss?", options: ["a", "b"], expected_answer: "a" });
    expect(c).toMatchObject({ id: "card-1", kind: "mcq", prompt: "What is loss?", options: ["a", "b"], expected_answer: "a" });
  });
  it("survives a missing prompt by using another name, or drops the card", () => {
    expect(normalizeCheckCard({ concept_id: "x", question: "Why?" })?.prompt).toBe("Why?");
    expect(normalizeCheckCard({ concept_id: "x", kind: "mcq" })).toBeNull();
    expect(normalizeCheckCard(null)).toBeNull();
    expect(normalizeCheckCard("nope")).toBeNull();
  });
  it("fills in a missing kind and ignores junk options", () => {
    expect(normalizeCheckCard({ prompt: "p", options: ["a", 3, null, ""] })).toMatchObject({ kind: "mcq", options: ["a", "3"] });
    expect(normalizeCheckCard({ prompt: "p" })).toMatchObject({ kind: "numeric", options: undefined });
    expect(normalizeCheckCard({ prompt: "p", kind: "weird", options: "a,b" })?.kind).toBe("numeric");
  });
  it("keeps the mix-up together with the answer that shows it", () => {
    const c = normalizeCheckCard({ prompt: "p", options: ["a", "b", "c"], misconception_hint: "h", misconception_answer: " b " });
    expect(c).toMatchObject({ misconception_hint: "h", misconception_answer: "b" });
    expect(normalizeCheckCard({ prompt: "p", misconception_answer: 9 })?.misconception_answer).toBe("9");
  });
  it("gives every card an id", () => {
    expect(normalizeCheckCard({ prompt: "p" })!.id).toMatch(/^card-/);
  });
});

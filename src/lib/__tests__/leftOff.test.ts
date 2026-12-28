import { describe, expect, it } from "vitest";
import type { TutorTurn } from "../../types/lumen";
import { leftOff } from "../leftOff";

const turn = (over: Partial<TutorTurn>): TutorTurn => ({ id: "t", role: "assistant", text: "", tools: [], timestamp: "", ...over });
const card = (answered?: boolean) => ({ id: "c", concept_id: "derivative", kind: "mcq" as const, prompt: "?", answered });

describe("leftOff", () => {
  it("offers nothing for an empty lesson, or one that only holds an instrument", () => {
    expect(leftOff([], "Derivative")).toBeNull();
    expect(leftOff([turn({})], "Derivative")).toBeNull();
  });

  it("knows whether a question is still open", () => {
    expect(leftOff([turn({ text: "Slope is steepness." })], "Slope")).toEqual({ title: "Slope", waiting: false });
    expect(leftOff([turn({ checkCard: card() })], "Slope")?.waiting).toBe(true);
    expect(leftOff([turn({ checkCard: card(true) }), turn({ text: "Right." })], "Slope")?.waiting).toBe(false);
  });
});

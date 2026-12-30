import { describe, expect, it } from "vitest";
import { lessonName, lessonTitle } from "../lessonTitle";
import type { TutorTurn } from "../../types/lumen";

const asked = (text: string) => [{ id: "u", role: "user", text, tools: [], timestamp: "" } as TutorTurn];

describe("lessonTitle", () => {
  it("names a lesson after what was asked", () => {
    expect(lessonTitle(asked("Teach me Derivative (`derivative`)."))).toBe("Derivative");
    expect(lessonTitle(asked("I'm stuck on this: why ice floats"))).toBe("Why ice floats");
    expect(lessonTitle(asked("teach me slope"))).toBe("Slope");
    expect(lessonTitle(asked("x".repeat(80)))).toHaveLength(48);
    expect(lessonTitle([])).toBe("New lesson");
  });
});

describe("lessonName", () => {
  it("prefers the goal, then the idea quizzed, then the question", () => {
    const concepts = [{ id: "function", name: "Function" }];
    const quiz = [...asked("Quiz me"), { checkCard: { concept_id: "function" } } as unknown as TutorTurn];
    expect(lessonName(quiz, "Derivative", concepts)).toBe("Derivative");
    expect(lessonName(quiz, undefined, concepts)).toBe("Function");
    expect(lessonName(asked("Quiz me"), undefined, concepts)).toBe("Quiz me");
  });

  it("goes by the instruments opened when nothing has been asked", () => {
    const bench = [{ id: "bench-wave_lab-1", role: "assistant", text: "", tools: [], timestamp: "" } as TutorTurn];
    expect(lessonName(bench, undefined, [], ["Waves"])).toBe("Waves");
    expect(lessonName(bench, undefined, [], ["Waves", "Motion Lab", "Chance"])).toBe("Waves and Motion Lab");
    expect(lessonName(asked("why is the sky blue"), undefined, [], ["Waves"])).toBe("Why is the sky blue");
  });
});

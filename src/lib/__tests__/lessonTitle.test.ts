import { describe, expect, it } from "vitest";
import { lessonTitle } from "../lessonTitle";
import type { TutorTurn } from "../../types/lumen";

const asked = (text: string) => [{ id: "u", role: "user", text, tools: [], timestamp: "" } as TutorTurn];

describe("lessonTitle", () => {
  it("names a lesson after what was asked", () => {
    expect(lessonTitle(asked("Teach me Derivative (`derivative`)."))).toBe("Derivative");
    expect(lessonTitle(asked("x".repeat(80)))).toHaveLength(48);
    expect(lessonTitle([])).toBe("New lesson");
  });
});

import { describe, expect, it } from "vitest";
import { fadedNote, wasLearned } from "../fading";

describe("fading", () => {
  it("says what an idea was before it faded", () => {
    expect(fadedNote({ mastery: 0.62, learned: 0.8 })).toBe("It was 80% when you last answered. A right answer brings it back.");
  });

  it("says nothing when the drop would not show, or was never recorded", () => {
    expect(fadedNote({ mastery: 0.796, learned: 0.8 })).toBeNull();
    expect(fadedNote({ mastery: 0.8 })).toBeNull();
  });

  it("falls back to mastery where nothing was recorded", () => {
    expect(wasLearned({ mastery: 0.5 })).toBe(0.5);
    expect(wasLearned({ mastery: 0.5, learned: 0.7 })).toBe(0.7);
  });
});

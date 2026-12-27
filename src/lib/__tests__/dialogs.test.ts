import { describe, expect, it } from "vitest";
import { nextFocus } from "../dialogs";

describe("Tab in a dialog", () => {
  const items = ["close", "name", "save"];
  it("goes round at both ends and is left alone between them", () => {
    expect(nextFocus(items, "save", false)).toBe("close");
    expect(nextFocus(items, "close", true)).toBe("save");
    expect(nextFocus(items, "name", false)).toBeNull();
    expect(nextFocus(items, "name", true)).toBeNull();
  });
  it("comes in from the page behind", () => {
    expect(nextFocus(items, "map", false)).toBe("close");
    expect(nextFocus(items, null, true)).toBe("save");
    expect(nextFocus([], "map", false)).toBeNull();
  });
});

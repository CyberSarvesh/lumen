import { describe, expect, it } from "vitest";
import { describeAction } from "../shown";

describe("describeAction", () => {
  it("says what the tutor did", () => {
    expect(describeAction("set_point", { x0: 2 })).toBe("moved the point to x = 2");
    expect(describeAction("show_tangent", { visible: true })).toBe("drew the tangent line");
    expect(describeAction("set_learning_rate", {})).toBe("set the learning rate");
  });
});

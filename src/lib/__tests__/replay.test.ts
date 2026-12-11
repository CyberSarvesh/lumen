import { describe, expect, it } from "vitest";
import { replayActions } from "../replay";
import type { TutorTurn } from "../../types/lumen";

const turn = (...names: string[]) =>
  ({ tools: names.map((name) => ({ id: name, name, category: "component", input: {}, done: true })) }) as unknown as TutorTurn;

describe("replayActions", () => {
  it("replays, in order, only what was done to instruments still in the lesson", () => {
    const turns = [turn("add_concept", "function_plotter__set_expr"), turn("gradient_descent__step", "function_plotter__set_point")];
    expect(replayActions(turns, { function_plotter: "a" }).map((a) => a.action)).toEqual(["set_expr", "set_point"]);
  });
});

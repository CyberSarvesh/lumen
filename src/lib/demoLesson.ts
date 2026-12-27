// A short sample lesson for the browser preview only (no tutor runs there), so the
// lesson screen can be judged with real content. It follows the seeded learner:
// the open misconception about Derivative on the way to Gradient Descent.
import type { TutorTurn } from "../types/lumen";

const minutesAgo = (m: number) => new Date(Date.now() - m * 60_000).toISOString();

const done = (id: string, name: string, category: "graph" | "component" | "workspace" | "assessor" = "graph") => ({
  id,
  name,
  category,
  input: {},
  output: { preview: true },
  done: true,
});

export function demoLesson(): {
  turns: TutorTurn[];
  anchors: Record<string, string>;
  focusId: string;
  pathTargetId: string;
} {
  const turns: TutorTurn[] = [
    {
      id: "demo-1",
      role: "assistant",
      timestamp: minutesAgo(9),
      tools: [
        done("t1", "learning_path"),
        done("t2", "blocking_misconceptions"),
        done("t3", "find_bridges"),
      ],
      text: [
        "Last time, on $f(x) = x^2$ at $x = 2$, you said the derivative was $4$ *because the curve is at height $4$ there*. That reasoning is casting a long shadow on your map: gradient descent, the chain rule and backpropagation all rest on it.",
        "So before gradient descent, let's pull apart two numbers that live at the same point.",
        "The **height** $f(x_0)$ says *where* the curve is. The **slope** $f'(x_0)$ says *which way it is heading*: how much $f$ rises for each small step to the right. You already hold this idea from physics, where your position at a moment and your velocity at that moment are different questions.",
      ].join("\n\n"),
    },
    {
      id: "demo-2",
      role: "user",
      timestamp: minutesAgo(6),
      tools: [],
      text: "ok so at x = 2 the height is 4, but the tangent could be steeper than that? I don't see how to get the slope without the formula",
    },
    {
      id: "demo-3",
      role: "assistant",
      timestamp: minutesAgo(5),
      tools: [done("t4", "function_plotter__set_point", "component"), done("t5", "function_plotter__show_tangent", "component")],
      text: [
        "That's the right question. Read the slope off the tangent itself: from the point, take one step right and see how far the line climbs. At $x_0 = 2$ it climbs $4$, so $f'(2) = 4$. Here it happens to equal the height, which is exactly why the mistake felt right.",
        "Drag the point to $x_0 = 1$ and the two come apart: the height is $1$, but the tangent climbs $2$ for every step.",
        "$$f(x) = x^2 \\quad\\Longrightarrow\\quad f'(x) = 2x$$",
        "Before building anything on this, one check.",
      ].join("\n\n"),
      checkCard: {
        id: "demo-check",
        concept_id: "derivative",
        kind: "mcq",
        prompt: "On $f(x) = x^2$, what are the slope and the height at $x = 3$?",
        options: [
          "$f'(3) = 9$ and $f(3) = 9$",
          "$f'(3) = 6$ and $f(3) = 9$",
          "$f'(3) = 3$ and $f(3) = 6$",
        ],
        expected_answer: "$f'(3) = 6$ and $f(3) = 9$",
        misconception_hint: "Reads the derivative as the function's height.",
        misconception_answer: "$f'(3) = 9$ and $f(3) = 9$",
      },
    },
  ];
  return {
    turns,
    anchors: { function_plotter: "demo-1" },
    focusId: "derivative",
    pathTargetId: "gradient-descent",
  };
}

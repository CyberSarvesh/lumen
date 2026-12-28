import type { Show, WrittenLesson } from "./types";

const plot = (action: string, args: Record<string, unknown>): Show => ({ on: "function_plotter", action, args });

export const slope: WrittenLesson = {
  id: "slope-not-height",
  idea: "derivative",
  ideaName: "Derivative",
  subject: "maths",
  title: "Slope, not height",
  minutes: 5,
  mixUp: "A derivative at x0 is the height (y-value) of the function f(x0) rather than the slope of its tangent line.",
  ideas: [
    { name: "Function", subject: "maths", about: "A rule that gives one output for each input." },
    { name: "Slope", subject: "maths", about: "How steep a line is: how far it rises for each step to the right.", rests_on: ["Function"] },
    { name: "Limit", subject: "maths", about: "The value a function closes in on as its input closes in on a point.", rests_on: ["Function"] },
    { name: "Tangent Line", subject: "maths", about: "The straight line that touches a curve at a point and heads the same way.", rests_on: ["Slope", "Limit"] },
    { name: "Derivative", subject: "maths", about: "How fast a function is changing at a point: the slope of its tangent line there.", rests_on: ["Limit", "Tangent Line"] },
    { name: "Chain Rule", subject: "maths", about: "How to differentiate one function inside another.", rests_on: ["Derivative"] },
    { name: "Partial Derivative", subject: "maths", about: "The slope in one direction while everything else is held still.", rests_on: ["Derivative"] },
    { name: "Gradient Vector", subject: "maths", about: "All the partial derivatives together: it points the steepest way up.", rests_on: ["Partial Derivative"] },
    { name: "Gradient Descent", subject: "ai", about: "Finding a low point by stepping downhill, again and again.", rests_on: ["Derivative", "Gradient Vector"] },
    { name: "Backpropagation", subject: "ai", about: "How a neural network works out which way to change each weight.", rests_on: ["Chain Rule", "Gradient Descent"] },
  ],
  steps: [
    {
      // No plotter yet: its labels would answer this one.
      text: "Picture a curve, like the outline of a hill, and one point sitting on it.\n\nTwo different numbers live at that point: how **high** the curve is there, and how **steeply** it is climbing. One of them is written $f(x)$. The other is the derivative, $f'(x)$.",
      ask: {
        kind: "mcq",
        prompt: "Which one does the derivative tell you?",
        options: ["How high the curve is at that point", "How steeply the curve is climbing at that point", "How far the point is from zero"],
        answer: "How steeply the curve is climbing at that point",
        trap: "How high the curve is at that point",
      },
      right: { text: "Right. The height says **where** the curve is. The derivative says **which way it is heading**, and how fast. Here are both on $f(x) = x^2$: at $x = 1$ it is $1$ high, and climbing $2$ for each step.", show: [plot("set_expr", { expr: "x^2" }), plot("set_point", { x0: 1 }), plot("show_tangent", { visible: true })] },
      mixedUp: { text: "That one is the height, $f(x)$, and mixing the two up is one of the most common slips there is. The derivative is the other number: how steeply the curve is climbing. Here are both on $f(x) = x^2$: at $x = 1$ it is $1$ high, and climbing $2$ for each step.", show: [plot("set_expr", { expr: "x^2" }), plot("set_point", { x0: 1 }), plot("show_tangent", { visible: true })] },
      wrong: { text: "It's the steepness. The height, $f(x)$, says **where** the curve is. The derivative, $f'(x)$, says **which way it is heading**, and how fast. Here are both on $f(x) = x^2$: at $x = 1$ it is $1$ high, and climbing $2$ for each step.", show: [plot("set_expr", { expr: "x^2" }), plot("set_point", { x0: 1 }), plot("show_tangent", { visible: true })] },
    },
    {
      text: "You can read the steepness off the straight line that just touches the curve. It's called the tangent. From the point, go one step right and see how far that line climbs.\n\nNow a new curve. Its lowest point is at $x = 0$, and even there it is $1.5$ high.",
      show: [plot("set_expr", { expr: "0.4*x^2 + 1.5" }), plot("set_point", { x0: -2 }), plot("show_tangent", { visible: true }), plot("highlight", { target: "tangent" })],
      ask: {
        kind: "predict",
        prompt: "I'm about to slide the point to $x = 0$. What will the derivative be there?",
        options: ["$1.5$", "$0$", "$0.4$"],
        answer: "$0$",
        trap: "$1.5$",
      },
      right: { text: "Yes. The curve is $1.5$ high there, but look at the tangent: it lies flat. No climb, so the derivative is $0$.", show: [plot("set_point", { x0: 0 })] },
      mixedUp: { text: "$1.5$ is how high the curve is. Now look at the tangent: it lies flat. The curve isn't climbing or falling there, so the derivative is $0$.", show: [plot("set_point", { x0: 0 })] },
      wrong: { text: "It's $0$. Look at the tangent: it lies flat. The curve is still $1.5$ high, but it isn't climbing or falling there.", show: [plot("set_point", { x0: 0 })] },
    },
    {
      text: "So a curve can be high and have no slope at all. It works the other way too: a slope can be **negative**, when the curve falls as you move right.\n\nBack to $f(x) = x^2$. At $x = 1$ the height is $1$ and the slope is $2$. Over on the left, at $x = -1$, the height is $1$ again.",
      show: [plot("set_expr", { expr: "x^2" }), plot("set_point", { x0: 1 })],
      ask: {
        kind: "predict",
        prompt: "What will the derivative be at $x = -1$?",
        options: ["$1$", "$2$", "$-2$"],
        answer: "$-2$",
        trap: "$1$",
      },
      right: { text: "Yes: $-2$. The height is the same as before, but here the curve is falling, so the slope is below zero.", show: [plot("set_point", { x0: -1 })] },
      mixedUp: { text: "$1$ is the height again. Watch the tangent: it drops $2$ for each step right. The derivative is $-2$.", show: [plot("set_point", { x0: -1 })] },
      wrong: { text: "It's $-2$. It's just as steep as at $x = 1$, but here the curve is falling as you move right, so the slope is below zero.", show: [plot("set_point", { x0: -1 })] },
    },
    {
      text: "Last one, and this time without a curve to look at.\n\nA ball is thrown straight up. $h(t)$ is its height in metres after $t$ seconds. You're told that $h(2) = 20$ and $h'(2) = 0$.",
      ask: {
        kind: "mcq",
        prompt: "What is the ball doing at $t = 2$?",
        options: ["Lying on the ground", "At the top of its flight, for an instant neither rising nor falling", "Rising at $20$ metres per second"],
        answer: "At the top of its flight, for an instant neither rising nor falling",
        trap: "Lying on the ground",
      },
      right: { text: "Exactly. $h(2) = 20$ says it is $20$ metres up. $h'(2) = 0$ says that, for that instant, it isn't going up or down." },
      mixedUp: { text: "$h'(2) = 0$ isn't its height. Its height is $h(2) = 20$ metres. The derivative says how fast the height is changing, and for that instant it isn't: the ball is at the top." },
      wrong: { text: "$20$ is its height, and $h'(2) = 0$ is how fast that height is changing. Up high, and for an instant not moving up or down: the ball is at the top." },
    },
  ],
  end: "That's the whole idea. **The height says where you are. The derivative says which way you're heading, and how fast.**\n\nA lot rests on it. Gradient descent, the method that trains most AI models, never sees the whole curve. It only feels the slope under its feet.",
};

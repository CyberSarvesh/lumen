import type { Show, WrittenLesson } from "./types";

const ball = (action: string, args: Record<string, unknown> = {}): Show => ({ on: "gradient_descent", action, args });

export const stepSize: WrittenLesson = {
  id: "bigger-steps",
  idea: "learning-rate",
  ideaName: "Learning Rate",
  subject: "ai",
  title: "Are bigger steps faster?",
  minutes: 5,
  mixUp: "A larger learning rate always makes gradient descent converge faster to the minimum.",
  ideas: [
    { name: "Loss Function", subject: "ai", about: "One number for how wrong a model is. Training tries to make it small." },
    { name: "Optimization", subject: "ai", about: "Searching for the settings that make a number as small, or as big, as possible.", rests_on: ["Loss Function"] },
    { name: "Derivative", subject: "maths", about: "How fast a function is changing at a point: the slope of its tangent line there." },
    { name: "Gradient Descent", subject: "ai", about: "Finding a low point by stepping downhill, again and again.", rests_on: ["Derivative", "Optimization"] },
    { name: "Learning Rate", subject: "ai", about: "How long each step of gradient descent is, for a given slope.", rests_on: ["Gradient Descent"] },
    { name: "Local Minima & Saddle Points", subject: "ai", about: "Places where the slope is zero but the loss could still be lower elsewhere.", rests_on: ["Gradient Descent"] },
  ],
  steps: [
    {
      text: "This curve is a **loss**: how wrong a model is, for each value of one setting. The ball wants the lowest point.\n\nIt can only feel the slope under it. So it takes a step downhill, feels again, and repeats. The **learning rate** decides how long each step is. Here it's $0.1$, and the ball creeps towards the bottom.",
      show: [ball("set_mode", { mode: "1d" }), ball("set_surface", { surface: "quadratic" }), ball("set_learning_rate", { lr: 0.1 }), ball("set_start", { x: 2.5 }), ball("step", { count: 5 })],
      ask: {
        kind: "predict",
        prompt: "I'm about to turn the learning rate up to $1.1$, eleven times bigger. What will the ball do?",
        options: ["Reach the bottom much faster", "Jump over the bottom, further away each time", "Stop moving"],
        answer: "Jump over the bottom, further away each time",
        trap: "Reach the bottom much faster",
      },
      right: { text: "Right. Each step is longer than the distance to the bottom, so it lands on the far side, **higher up**. It's steeper there, so the next step is longer still.", show: [ball("set_start", { x: 1 }), ball("set_learning_rate", { lr: 1.1 }), ball("step", { count: 5 })] },
      mixedUp: { text: "Watch. Each step is longer than the distance to the bottom, so it lands on the far side, **higher up**. It's steeper there, so the next step is longer still. It never arrives.", show: [ball("set_start", { x: 1 }), ball("set_learning_rate", { lr: 1.1 }), ball("step", { count: 5 })] },
      wrong: { text: "It jumps over the bottom, and lands further away each time. The step is longer than the distance it had to go, and the higher it lands, the steeper it is and the longer the next step.", show: [ball("set_start", { x: 1 }), ball("set_learning_rate", { lr: 1.1 }), ball("step", { count: 5 })] },
    },
    {
      text: "So there is such a thing as too big. Let's come back down, but only a little: $0.9$.",
      show: [ball("set_start", { x: 2.5 }), ball("set_learning_rate", { lr: 0.9 })],
      ask: {
        kind: "predict",
        prompt: "What will the ball do at $0.9$ on this same curve?",
        options: ["Swing from side to side, closing in on the bottom", "Slide straight down one side", "Fly away again"],
        answer: "Swing from side to side, closing in on the bottom",
      },
      right: { text: "Yes. It still overshoots every time, but each landing is a little lower than the last, so it gets there in the end.", show: [ball("step", { count: 10 })] },
      wrong: { text: "It swings. It still jumps over the bottom every time, but each landing is a little lower than the last, so it gets there in the end.", show: [ball("step", { count: 10 })] },
    },
    {
      text: "Now one step by hand. The rule is\n\n$$\\text{new place} = \\text{old place} - \\text{learning rate} \\times \\text{slope}$$\n\nThe ball is at $3$, where the slope is $6$. The learning rate is $0.1$.",
      ask: {
        kind: "mcq",
        prompt: "Where does the next step land?",
        options: ["$2.4$", "$3.6$", "$0.6$"],
        answer: "$2.4$",
      },
      right: { text: "Right: $3 - 0.1 \\times 6 = 2.4$. The minus sign is what makes it go down instead of up." },
      wrong: { text: "It's $2.4$: the step is $0.1 \\times 6 = 0.6$, and it's taken **away** from $3$. Adding it would send the ball uphill." },
    },
    {
      text: "Last one, from real life. You start training a model, and after each step the loss reads $2.0$, then $2.9$, then $4.2$.",
      ask: {
        kind: "mcq",
        prompt: "What would you try first?",
        options: ["A bigger learning rate, to get there sooner", "A smaller learning rate", "The same learning rate, for longer"],
        answer: "A smaller learning rate",
        trap: "A bigger learning rate, to get there sooner",
      },
      right: { text: "That's it. A loss that climbs step after step is usually the ball jumping over the bottom. Shorter steps bring it back." },
      mixedUp: { text: "Think of the ball at $1.1$: the loss climbed every step because the steps were too long already. Longer ones would make it worse. Try a **smaller** rate first." },
      wrong: { text: "Waiting won't help: the loss is climbing because each step jumps over the bottom. Try a **smaller** learning rate first." },
    },
  ],
  end: "**Too small and it crawls. Too big and it never lands.** The best learning rate depends on how steep the curve is, which is why people training models try several.",
};

import type { ComponentManifest } from "../types";

export const manifest: ComponentManifest = {
  id: "gradient_descent",
  title: "Gradient Descent Visualizer",
  subject: "ai",
  description:
    "Explore 1D and 2D loss surfaces, tune the learning rate, and step downhill opposite the gradient to see convergence, oscillation, or divergence.",
  concepts: ["loss-function", "gradient-descent", "learning-rate", "local-minima"],
  state: {
    mode: "1d",
    surface: "quadratic",
    learningRate: 0.15,
    theta: [2.6, 1.8],
    stepCount: 0,
  },
  actions: {
    set_mode: {
      args: { mode: "string" },
      desc: "Switch between '1d' curve and '2d' contour loss surface",
    },
    set_surface: {
      args: { surface: "string" },
      desc: "Choose loss surface: 'quadratic' (convex bowl) or 'nonconvex' (local minima)",
    },
    set_learning_rate: {
      args: { lr: "number" },
      desc: "Set the learning rate (0.01 to 1.2)",
    },
    set_start: {
      args: { x: "number", y: "number" },
      desc: "Reset optimization starting parameter(s)",
    },
    step: {
      args: { count: "number" },
      desc: "Take one or more animated gradient descent steps",
    },
    reset: {
      args: {},
      desc: "Reset trajectory back to starting point",
    },
    annotate: {
      args: { text: "string" },
      desc: "Show an explanatory callout banner on the visualizer",
    },
  },
  events: ["step_taken", "param_changed", "reset"],
};

import type { ComponentManifest } from "../types";

export const manifest: ComponentManifest = {
  id: "function_plotter",
  title: "Function Plotter",
  subject: "maths",
  description:
    "Plot mathematical functions, drag a point x0 along the curve, show the tangent line, and inspect height f(x0) vs. instantaneous slope f'(x0).",
  concepts: ["function", "slope", "derivative", "tangent-line"],
  state: {
    expr: "x^2",
    x0: 1.0,
    showTangent: false,
    xRange: [-4, 4],
    highlight: null,
    annotation: null,
  },
  actions: {
    set_expr: {
      args: { expr: "string" },
      desc: "Plot a new function expression in x, e.g. 'x^2', 'x^3 - 2*x', 'sin(x)'",
    },
    set_point: {
      args: { x0: "number" },
      desc: "Smoothly move the point of interest x0 along the curve",
    },
    show_tangent: {
      args: { visible: "boolean" },
      desc: "Show or hide the tangent line and slope triangle at x0",
    },
    highlight: {
      args: { target: "string" },
      desc: "Visually emphasize part of the plot: 'tangent', 'height', 'point', 'slope', or 'none'",
    },
    annotate: {
      args: { text: "string", anchor: "string" },
      desc: "Place a scholarly callout label near 'point', 'tangent', or 'top'",
    },
  },
  events: ["param_changed", "point_moved", "user_prediction"],
};

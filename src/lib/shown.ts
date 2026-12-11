// What the tutor just did to an instrument, in the learner's words, so a change
// on screen reads as a demonstration and not as something moving by itself.

export function describeAction(action: string, args: Record<string, unknown>): string {
  const num = (v: unknown) => (typeof v === "number" ? String(Number(v.toFixed(2))) : "");
  switch (action) {
    case "set_expr":
      return `plotted f(x) = ${String(args.expr ?? "")}`;
    case "set_point":
      return `moved the point to x = ${num(args.x0)}`;
    case "show_tangent":
      return args.visible === false ? "hid the tangent line" : "drew the tangent line";
    case "highlight":
      return `highlighted the ${String(args.target ?? "")}`;
    case "annotate":
      return `labelled it “${String(args.text ?? "")}”`;
    default:
      return action.replace(/_/g, " ");
  }
}

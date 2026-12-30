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
    case "set_learning_rate":
      return `set the learning rate${num(args.lr) && ` to ${num(args.lr)}`}`;
    case "set_text":
      return `began with “${String(args.text ?? "")}”`;
    case "write":
      return args.count === 1 ? "let it write one word" : "let it write";
    case "show_read":
      return args.on === false ? "hid what it read" : "showed what it read";
    case "place_dots":
      return args.layout === "sides" ? "put down dots on two sides" : args.layout === "messy" ? "put down messy dots" : `put down ${args.layout === "ring" ? "a ring of" : "corners of"} dots`;
    case "set_neurons":
      return args.count === 0 ? "took its neurons away" : `gave it ${num(args.count)} ${args.count === 1 ? "neuron" : "neurons"}`;
    case "train":
      return `trained it for ${num(args.passes) || "some"} passes`;
    case "forget":
      return "started it again, untrained";
    case "show_new_dots":
      return args.on === false ? "hid the new dots" : "showed the dots it never saw";
    case "set_sentence":
      return "changed the sentence";
    case "look_from":
      return `looked from “${String(args.word ?? "")}”`;
    case "show_look":
      return args.which === 1 ? "showed the first look" : "showed the second look";
    case "only_look_back":
      return args.on === false ? "let words look ahead too" : "let words look only back";
    case "set_wave":
      return "changed the wave";
    case "second_wave":
      return args.on === false ? "took the second wave away" : args.on ? "added a second wave" : "shifted the second wave";
    case "play":
      return "set it going";
    case "rewind":
      return "went back to the start";
    case "set_experiment":
      return args.kind === "coin" ? "took out a coin" : args.kind === "die" ? "took out a die" : "took out two dice";
    case "throw_it":
      return args.times === 1 ? "threw it once" : `threw it ${Number(args.times).toLocaleString("en")} times`;
    case "clear_throws":
      return "started counting again";
    case "set_ground":
      return `made the ground ${args.shade === "middle" ? "an in-between brown" : String(args.shade)}`;
    case "set_birds":
      return args.on === false ? "took the birds away" : "brought in the birds";
    case "set_variety":
      return args.on === false ? "made the beetles all alike" : "let the beetles differ";
    case "pass_generations":
      return args.count === 1 ? "let one generation pass" : `let ${num(args.count)} generations pass`;
    case "new_population":
      return "started with the first beetles again";
    case "set_start":
      return typeof args.x === "number" ? `put the ball at ${num(args.x)}` : "started again";
    case "step":
      return `took ${num(args.count) || 1} ${args.count === 1 || args.count === undefined ? "step" : "steps"}`;
    case "set_launch": {
      const says = [
        typeof args.speed === "number" && `${num(args.speed)} m/s`,
        typeof args.angle === "number" && (args.angle === 90 ? "straight up" : `at ${num(args.angle)}°`),
      ].filter(Boolean);
      return says.length ? `aimed the throw: ${says.join(", ")}` : "changed the throw";
    }
    case "launch":
      return "threw the ball";
    case "seek":
      return `stopped it at ${num(args.time)} s`;
    case "set_gravity":
      return `set gravity to ${typeof args.g === "string" ? args.g[0].toUpperCase() + args.g.slice(1) : `${num(args.g)} m/s²`}`;
    case "set_temperature":
      return typeof args.value === "number" ? `set the temperature to ${args.value.toFixed(1)}` : `set ${num(args.kelvin)} K`;
    case "set_catalyst":
      return args.on === false ? "took out the catalyst" : "added a catalyst";
    case "set_reversible":
      return args.on === false ? "made it one-way" : "let it run both ways";
    case "run":
      return "started the reaction";
    case "add_reactant":
      return "added more A";
    case "set_cell":
      return `drew ${args.cell === "animal" ? "an animal" : "a plant"} cell`;
    case "select_part":
      return `picked out the ${String(args.part ?? "")}`;
    case "show_differences":
      return "lit up what only this cell has";
    case "compare":
      return "kept the last throw to compare";
    case "clear_comparison":
      return "cleared the last throw";
    case "set_mode":
      return args.mode === "2d" ? "switched to a surface" : "switched to a curve";
    case "set_surface":
      return args.surface === "nonconvex" ? "drew a curve with two valleys" : "drew a simple bowl";
    case "annotate":
      return `labelled it “${String(args.text ?? "")}”`;
    default:
      return action.replace(/_/g, " ");
  }
}

import type { ComponentManifest } from "../types";

export const manifest: ComponentManifest = {
  id: "tiny_network",
  title: "Tiny Network",
  subject: "ai",
  description:
    "A real neural network (two inputs, one layer of 0 to 12 neurons, one output), trained live by backpropagation to tell warm round dots from cool square ones. The background shows what it would say everywhere. It learns from the dots drawn; 200 more, made the same way, are kept aside to see how it does on dots it never saw. In 'messy' about one dot in seven has the wrong colour, so a big network trained for long memorises them and does worse on new dots. With 0 neurons it can only draw a straight line.",
  concepts: ["neural-network", "overfitting", "classification", "backpropagation", "test-data", "training-data", "neuron"],
  state: { layout: "sides", dots: 30, neurons: 4, passes: 0, wrongOnItsDots: 0.5, wrongOnNewDots: 0.5, training: false },
  actions: {
    place_dots: { args: { layout: "string" }, desc: "Put down a set of dots and start untrained: 'sides' (a straight line splits them), 'ring', 'corners' or 'messy' (as sides, with some wrong colours)" },
    set_neurons: { args: { count: "number" }, desc: "Use this many neurons (0 to 12) and start untrained" },
    train: { args: { passes: "number" }, desc: "Train for this many more passes over all its dots (1 to 3000 in all). 20 is little, 400 is a lot" },
    stop_training: { args: {}, desc: "Stop where it is" },
    forget: { args: {}, desc: "Back to untrained, with the same dots" },
    show_new_dots: { args: { on: "boolean" }, desc: "Draw the dots kept aside, as outlines, or hide them" },
    add_dot: { args: { x: "number", y: "number", warm: "boolean" }, desc: "Add one dot to learn from; x and y from -1 to 1, y upwards" },
    clear_dots: { args: {}, desc: "Take every dot away, for the learner to place their own by clicking. There are then no new dots to test on" },
    annotate: { args: { text: "string" }, desc: "Show a short note under the controls" },
  },
  events: ["training_finished", "dots_changed", "param_changed"],
};

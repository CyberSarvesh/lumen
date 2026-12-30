import type { ComponentManifest } from "../types";

export const manifest: ComponentManifest = {
  id: "chance_lab",
  title: "Chance",
  subject: "maths",
  description:
    "Flip a coin or throw one or two dice, once or ten thousand times, and see what came up. For the coin it draws the share of heads settling towards a half, and keeps count of what came right after five heads in a row (it is still about even: a coin has no memory). For dice it draws how often each total came up against how often it should.",
  concepts: ["probability", "expectation"],
  state: { experiment: "coin", thrown: 0, counts: {}, shareOfHeads: null, afterFiveHeads: { heads: 0, tails: 0 } },
  actions: {
    set_experiment: { args: { kind: "string" }, desc: "'coin', 'die' or 'two_dice' (their total). Clears the count" },
    throw_it: { args: { times: "number" }, desc: "Throw this many more times (1 to 10000). The count goes on from where it was" },
    clear_throws: { args: {}, desc: "Start counting again, with new luck" },
    annotate: { args: { text: "string" }, desc: "Show a short note under the controls" },
  },
  events: ["thrown"],
};

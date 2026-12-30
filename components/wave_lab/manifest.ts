import type { ComponentManifest } from "../types";

export const manifest: ComponentManifest = {
  id: "wave_lab",
  title: "Waves",
  subject: "physics",
  description:
    "A wave moving to the right at 1 m/s, with a cork floating on it that only bobs up and down while the tops go by. Change its size (0.1 to 0.5 m) and length (1 to 4 m), or add a second wave of the same length: their heights add, so they build up or cancel, and one coming the other way makes a standing wave. Simplified: on deep water a cork really goes round in a small circle, and long waves travel faster.",
  concepts: ["harmonic-oscillator", "position", "velocity"],
  state: { size: 0.3, length: 2, secondWave: false, playing: false, time: 0, topsHaveGone: 0, corkHasDrifted: 0, corkGoesUpAndDown: 0.3 },
  actions: {
    set_wave: { args: { size: "number", length: "number" }, desc: "Set the first wave's size (height of a top above the middle, 0.1 to 0.5 m) and length (top to top, 1 to 4 m)" },
    second_wave: {
      args: { on: "boolean", size: "number", shift: "number", opposite: "boolean" },
      desc: "Add a second wave of the same length, or take it away. shift in degrees: 0 in step, 180 its dips on the other's tops. opposite: it comes from the right",
    },
    play: { args: {}, desc: "Let it move" },
    pause: { args: {}, desc: "Hold it still" },
    rewind: { args: {}, desc: "Back to the start, held still" },
    annotate: { args: { text: "string" }, desc: "Show a short note under the controls" },
  },
  events: ["played", "param_changed"],
};

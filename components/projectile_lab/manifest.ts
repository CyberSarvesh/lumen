import type { ComponentManifest } from "../types";

export const manifest: ComponentManifest = {
  id: "projectile_lab",
  title: "Motion Lab",
  subject: "physics",
  description:
    "Projectile motion without air resistance: launch a ball, change speed (1-40 m/s), angle (0-90 degrees), launch height (0-50 m) and gravity, watch its velocity components and its height and vertical-velocity graphs, and compare two shots.",
  concepts: ["kinematics", "velocity", "acceleration", "position", "vector"],
  state: { speed: 20, angle: 45, height: 0, g: 9.81, t: 0, playing: false },
  actions: {
    set_launch: { args: { speed: "number", angle: "number", height: "number" }, desc: "Set any of launch speed (m/s), angle (degrees) and height (m); rewinds" },
    set_gravity: { args: { g: "number" }, desc: "Set gravity in m/s², or 'earth', 'mars' or 'moon'" },
    launch: { args: {}, desc: "Fly the ball from the start" },
    pause: { args: {}, desc: "Freeze the ball where it is" },
    seek: { args: { time: "number" }, desc: "Freeze at this many seconds after launch; use tPeak from the state for the top" },
    compare: { args: {}, desc: "Keep the current shot drawn faint, then change the launch to compare the two" },
    clear_comparison: { args: {}, desc: "Remove the faint shot" },
    annotate: { args: { text: "string" }, desc: "Show a short callout: a question or a link to the lesson, not a repeat of the numbers on screen" },
  },
  events: ["launched", "param_changed"],
};

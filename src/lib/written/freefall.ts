import type { Show, WrittenLesson } from "./types";

const lab = (action: string, args: Record<string, unknown> = {}): Show => ({ on: "projectile_lab", action, args });

export const freefall: WrittenLesson = {
  id: "top-of-the-throw",
  idea: "acceleration",
  ideaName: "Acceleration",
  subject: "physics",
  title: "The top of the throw",
  minutes: 5,
  mixUp: "At the top of its flight a ball has no acceleration, because it has stopped.",
  ideas: [
    { name: "Position", subject: "physics", about: "Where something is." },
    { name: "Velocity", subject: "physics", about: "How fast position changes, and in which direction.", rests_on: ["Position"] },
    { name: "Acceleration", subject: "physics", about: "How fast velocity changes, and in which direction.", rests_on: ["Velocity"] },
    { name: "Force", subject: "physics", about: "A push or a pull." },
    { name: "Newton's Second Law", subject: "physics", about: "Force equals mass times acceleration.", rests_on: ["Acceleration", "Force"] },
    { name: "Kinematics", subject: "physics", about: "Describing motion with position, velocity and acceleration.", rests_on: ["Acceleration"] },
    { name: "Mechanical Work", subject: "physics", about: "Energy moved by a force acting over a distance.", rests_on: ["Newton's Second Law"] },
    { name: "Harmonic Oscillator", subject: "physics", about: "Something pulled back towards the middle, so it swings.", rests_on: ["Newton's Second Law"] },
  ],
  steps: [
    {
      text: "A ball goes straight up at $20$ metres per second, with no air to slow it. Gravity takes over, it slows, and at the very top its speed is zero for an instant. Then it comes down.",
      show: [lab("clear_comparison"), lab("set_gravity", { g: "earth" }), lab("set_launch", { speed: 20, angle: 90, height: 0 })],
      ask: {
        kind: "predict",
        prompt: "What is the ball's acceleration at that instant, at the very top?",
        options: ["Zero, because it has stopped", "$9.8\\ \\text{m/s}^2$ downwards", "$9.8\\ \\text{m/s}^2$ upwards"],
        answer: "$9.8\\ \\text{m/s}^2$ downwards",
        trap: "Zero, because it has stopped",
      },
      right: { text: "Right. Watch the graph of vertical speed as it flies: one straight line, going down through zero without a bend. How steep that line is **is** the acceleration, and it never changes.", show: [lab("launch")] },
      mixedUp: { text: "It has stopped, but its speed is still **changing**. Watch the graph of vertical speed: one straight line, going down through zero without a bend. If the acceleration were zero up there, the ball would hang in the air for ever.", show: [lab("launch")] },
      wrong: { text: "It's $9.8\\ \\text{m/s}^2$ **downwards**, the whole way. Watch the graph of vertical speed: one straight line, always going down. That steady change is the acceleration.", show: [lab("launch")] },
    },
    {
      text: "Acceleration says how fast the velocity **changes**, not how fast the ball is moving. On Earth it takes about $10$ off the upward speed every second.\n\nOne second after the throw, the speed is about $+10$ (upwards). After two seconds it is about $0$.",
      show: [lab("seek", { time: 2 })],
      ask: {
        kind: "predict",
        prompt: "What will the vertical speed be after three seconds?",
        options: ["About $0$: it is still near the top", "About $+10$: the same as at one second", "About $-10$: it is falling"],
        answer: "About $-10$: it is falling",
      },
      right: { text: "Yes. Another second takes off another $10$: from $0$ to $-10$. The minus sign means downwards.", show: [lab("seek", { time: 3 })] },
      wrong: { text: "It's about $-10$. Every second takes off $10$: $+20$, $+10$, $0$, $-10$. Nothing special happens at zero, the change just carries on. The minus sign means downwards.", show: [lab("seek", { time: 3 })] },
    },
    {
      text: "Now throw it at an angle. The velocity has two parts: one across, one up and down. Gravity only pulls down.",
      show: [lab("set_launch", { speed: 20, angle: 45, height: 0 })],
      ask: {
        kind: "predict",
        prompt: "At the top of this arc, how is the ball moving?",
        options: ["Sideways only, as fast sideways as when it was thrown", "It has stopped", "Straight down"],
        answer: "Sideways only, as fast sideways as when it was thrown",
      },
      right: { text: "Right. The up-and-down part has reached zero, and the sideways part never changed: nothing pulls sideways.", show: [lab("seek", { time: 1.44 })] },
      wrong: { text: "It's still moving sideways, exactly as fast as when it was thrown. Only the up-and-down part has reached zero, because gravity pulls down and nothing pulls sideways.", show: [lab("seek", { time: 1.44 })] },
    },
    {
      text: "Last one. On the Moon, gravity is about a sixth as strong as here.",
      show: [lab("set_gravity", { g: "moon" }), lab("set_launch", { speed: 8, angle: 90, height: 0 })],
      ask: {
        kind: "predict",
        prompt: "You throw a ball straight up on the Moon. What is its acceleration at the very top?",
        options: ["Zero", "About $1.6\\ \\text{m/s}^2$ downwards", "$9.8\\ \\text{m/s}^2$ downwards"],
        answer: "About $1.6\\ \\text{m/s}^2$ downwards",
        trap: "Zero",
      },
      right: { text: "Yes. Weaker, but there the whole way, the top included. The line on the speed graph is less steep, and still perfectly straight.", show: [lab("launch")] },
      mixedUp: { text: "Its **speed** is zero there. Its acceleration is the Moon's gravity, about $1.6\\ \\text{m/s}^2$ downwards, and that never switches off. It's what brings the ball back.", show: [lab("launch")] },
      wrong: { text: "It's about $1.6\\ \\text{m/s}^2$ downwards: the Moon's own gravity, a sixth of ours, and the same the whole way up and down.", show: [lab("launch")] },
    },
  ],
  end: "**Velocity can be zero while it is changing.** The top of a throw is the moment the ball turns round, and acceleration is what turns it.\n\nThat's the idea inside Newton's second law: a force doesn't keep things moving, it changes how they move.",
};

import type { Show, WrittenLesson } from "./types";

const waves = (action: string, args: Record<string, unknown> = {}): Show => ({ on: "wave_lab", action, args });
const one = [waves("rewind"), waves("second_wave", { on: false }), waves("set_wave", { size: 0.3, length: 2 })];

export const corkOnWater: WrittenLesson = {
  id: "what-a-wave-carries",
  idea: "harmonic-oscillator",
  ideaName: "Harmonic Oscillator",
  subject: "physics",
  title: "What does a wave carry?",
  minutes: 5,
  mixUp: "A wave carries the water along with it.",
  ideas: [
    { name: "Position", subject: "physics", about: "Where something is, measured from a chosen point." },
    { name: "Velocity", subject: "physics", about: "How fast something moves, and which way.", rests_on: ["Position"] },
    { name: "Force", subject: "physics", about: "A push or a pull." },
    { name: "Newton's Second Law", subject: "physics", about: "A force changes how something moves: more force, or less mass, means a quicker change.", rests_on: ["Velocity", "Force"] },
    { name: "Harmonic Oscillator", subject: "physics", about: "Something that swings about one place, always pulled back towards the middle, like a weight on a spring.", rests_on: ["Newton's Second Law"] },
  ],
  steps: [
    {
      text: "A cork floats on a lake, on a day with no wind. Waves come from a passing boat, moving to the right.",
      ask: {
        kind: "predict",
        prompt: "After ten waves have gone by, where is the cork?",
        options: ["Carried along to the right with the waves", "About where it started", "Pulled to the left, against the waves"],
        answer: "About where it started",
        trap: "Carried along to the right with the waves",
      },
      right: { text: "Yes. Here is a cork, with waves going by. Follow the marked top: it goes right across. The cork goes up, down, up, down, and stays in its place.\n\nThe water under it does the same.", show: [...one, waves("play")] },
      mixedUp: { text: "It looks as if everything moves along. Here is a cork, with waves going by. Follow the marked top, and then the cork. The top goes right across. The cork goes up, down, up, down, and stays in its place.\n\nThe water under it does the same.", show: [...one, waves("play")] },
      wrong: { text: "Neither way. Here is a cork, with waves going by. Follow the marked top: it goes right across. The cork goes up, down, up, down, and stays in its place.\n\nThe water under it does the same.", show: [...one, waves("play")] },
    },
    {
      text: "Each bit of water swings about its own place, like a weight on a spring. That's a **harmonic oscillator**. Its neighbour does the same a moment later, and the next one a moment after that.",
      ask: {
        kind: "mcq",
        prompt: "So what is it that travels to the right?",
        options: ["The movement, passed from each bit of water to the next", "A thin layer of water on top", "Nothing at all: it only looks that way"],
        answer: "The movement, passed from each bit of water to the next",
      },
      right: { text: "Right, and energy goes with it. That's how a boat that is long gone can still rock you on the shore. It is like people in a stadium: the wave runs round, and everyone stays at their own seat." },
      wrong: { text: "Something does travel, or a boat far away could never rock you on the shore. It's the movement, and energy with it, handed from each bit of water to the next. It is like people in a stadium: the wave runs round, and everyone stays at their own seat." },
    },
    {
      text: "If a wave were a moving heap of water, two of them together would always make a bigger heap. Here is a second wave, just like the first. Soon I'll shift it, so that its dips fall on the other one's tops.",
      show: [waves("rewind"), waves("second_wave", { on: true, shift: 0, opposite: false, size: 0.3 })],
      ask: {
        kind: "predict",
        prompt: "What will the water look like then?",
        options: ["Twice as high", "Rough, with small quick waves", "Flat"],
        answer: "Flat",
      },
      right: { text: "Yes. Where one wave says *up*, the other says *down* by just as much, and the water does the sum. Headphones that cancel noise use the same trick, with sound.", show: [waves("second_wave", { shift: 180 }), waves("play")] },
      wrong: { text: "It goes flat. Where one wave says *up*, the other says *down* by just as much, and the water does the sum. Headphones that cancel noise use the same trick, with sound.", show: [waves("second_wave", { shift: 180 }), waves("play")] },
    },
    {
      text: "Last one, and no water this time. A friend shouts to you across a field. About a second later, you hear it.",
      ask: {
        kind: "mcq",
        prompt: "What has crossed the field?",
        options: ["The air from your friend's mouth", "A push, passed on through air that stayed about where it was", "Nothing: you hear it where it was made"],
        answer: "A push, passed on through air that stayed about where it was",
        trap: "The air from your friend's mouth",
      },
      right: { text: "That's it. Sound is a wave as well. Air crossing a field in a second would be a wind far stronger than any hurricane." },
      mixedUp: { text: "That air would have to cross the field in about a second, a wind far stronger than any hurricane. Sound is a wave: each bit of air pushes the next one, and swings back to its place, like the cork." },
      wrong: { text: "Something had to reach your ear, and it took a second. Sound is a wave: each bit of air pushes the next one, and swings back to its place, like the cork." },
    },
  ],
  end: "**A wave carries movement and energy, not the stuff it moves through.** This was a simple picture. On a real lake the cork goes round in a small circle, and drifts on very slowly. And near a beach, where waves break, water really is thrown forward.",
};

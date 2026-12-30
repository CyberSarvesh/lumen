import type { Show, WrittenLesson } from "./types";

const net = (action: string, args: Record<string, unknown> = {}): Show => ({ on: "tiny_network", action, args });

export const moreTraining: WrittenLesson = {
  id: "when-to-stop",
  idea: "overfitting",
  ideaName: "Overfitting",
  subject: "ai",
  title: "Can you train for too long?",
  minutes: 5,
  mixUp: "The longer a model trains, the better it gets.",
  ideas: [
    { name: "Training Data", subject: "ai", about: "The examples a model learns from." },
    { name: "Neural Network", subject: "ai", about: "Layers of simple units whose weights are changed, a little at a time, until the answers come out right.", rests_on: ["Training Data"] },
    { name: "Overfitting", subject: "ai", about: "When a model learns its examples by heart, accidents included, and does worse on anything new.", rests_on: ["Neural Network"] },
    { name: "Test Data", subject: "ai", about: "Examples kept aside, to see how a model does on something it never learned from.", rests_on: ["Overfitting"] },
  ],
  steps: [
    {
      text: "This is a real neural network with 8 neurons. It learns to tell warm dots from cool ones, using the 30 you see. Another 200 dots, made the same way, are kept aside. It never learns from those.\n\nIt has looked at its own dots 20 times, and gets **19%** of the new ones wrong.",
      show: [net("place_dots", { layout: "messy" }), net("set_neurons", { count: 8 }), net("train", { passes: 20 })],
      ask: {
        kind: "predict",
        prompt: "It goes on training, for 400 more passes. How will it do on the new dots then?",
        options: ["Better: it has had more practice", "Worse than now", "Exactly the same"],
        answer: "Worse than now",
        trap: "Better: it has had more practice",
      },
      right: {
        text: "Watch the two lines part. On its own 30 dots it ends up with **none** wrong. On the 200 new ones it gets about **30%** wrong, up from 19%.\n\nIt practised, but only ever on the same 30 dots.",
        show: [net("train", { passes: 400 })],
      },
      mixedUp: {
        text: "On its own 30 dots, yes: it ends up with **none** wrong. But look at the other line. On the 200 new ones it gets about **30%** wrong, up from 19%.\n\nMore practice did make it better, at those 30 dots. That isn't what we wanted it to learn.",
        show: [net("train", { passes: 400 })],
      },
      wrong: {
        text: "It does change. On its own 30 dots it ends up with **none** wrong. On the 200 new ones it gets about **30%** wrong, up from 19%.\n\nIt went on learning, but only ever from the same 30 dots.",
        show: [net("train", { passes: 400 })],
      },
    },
    {
      text: "Look at the line it has drawn. The dots follow a simple rule: warm above a slope, cool below. But about one in seven was given the wrong colour by accident, as happens with real data.",
      ask: {
        kind: "mcq",
        prompt: "Why does its line have those bends?",
        options: ["The real rule is that complicated", "It ran out of neurons", "It bent round the dots with the wrong colour"],
        answer: "It bent round the dots with the wrong colour",
      },
      right: { text: "Yes. It has no way to know which dots are accidents, so it learned those by heart too. A new dot that lands in one of those bends gets the wrong answer.\n\nThis is called **overfitting**." },
      wrong: { text: "The real rule is one straight slope, and it had neurons to spare. The bends go round the dots with the wrong colour. It can't know that those are accidents, so it learned them by heart too, and a new dot that lands in a bend gets the wrong answer.\n\nThis is called **overfitting**." },
    },
    {
      text: "Now the same dots, but with **no neurons** in between. It can only draw a straight line. In a moment it will train for just as long.",
      show: [net("set_neurons", { count: 0 })],
      ask: {
        kind: "predict",
        prompt: "How will this simpler one do on the new dots?",
        options: ["Better than the one with 8 neurons did", "Worse: it is too simple", "It will learn them by heart as well"],
        answer: "Better than the one with 8 neurons did",
      },
      right: { text: "Right: about **19%** wrong on new dots, however long it trains. It gets some of its own dots wrong, and that's a good sign here. Those are mostly the accidents.\n\nSo there are two ways out: use a simpler model, or stop training in time.", show: [net("train", { passes: 420 })] },
      wrong: { text: "It gets about **19%** wrong on new dots, however long it trains, against 30% before. It can't bend, so it can't learn the accidents by heart. It gets some of its own dots wrong, and that's a good sign here.\n\nSo there are two ways out: use a simpler model, or stop training in time.", show: [net("train", { passes: 420 })] },
    },
    {
      text: "Last one, from a hospital. A model looks for a disease in scans. Last week it was right on 90% of the scans it learned from, and on 88% of scans it had never seen. After another week of training, it is right on 99% and 81%.",
      ask: {
        kind: "mcq",
        prompt: "What should the team do?",
        options: ["Go back to last week's version", "Train it for one more week", "Use the new one, since 99% is higher"],
        answer: "Go back to last week's version",
        trap: "Train it for one more week",
      },
      right: { text: "Yes. Its patients will all be new, so 88 against 81 is the pair that counts. The 99 only says how well it knows scans that already have an answer." },
      mixedUp: { text: "Look at which number went up. The 99 is for scans it has already learned from. On new ones it fell from 88 to 81, and another week would most likely push the two further apart. Its patients will all be new." },
      wrong: { text: "The 99 is for scans it has already learned from, and those have their answers. On new ones it fell from 88 to 81. Its patients will all be new, so last week's version is the better one." },
    },
  ],
  end: "**Judge a model by what it hasn't seen.** While it trains, keep some examples aside, and stop when it no longer gets better on those. More *data* usually does help. More time on the same data helps only up to a point.\n\nThis isn't the last word: very large networks sometimes get worse and then better again. But the check is the same one.",
};

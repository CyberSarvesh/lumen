import type { Show, WrittenLesson } from "./types";

const flask = (action: string, args: Record<string, unknown> = {}): Show => ({ on: "reaction_kinetics", action, args });

export const balance: WrittenLesson = {
  id: "still-moving",
  idea: "chemical-equilibrium",
  ideaName: "Chemical Equilibrium",
  subject: "chemistry",
  title: "When a reaction settles",
  minutes: 5,
  mixUp: "At equilibrium a reaction has stopped.",
  ideas: [
    { name: "Concentration", subject: "chemistry", about: "How much of something is dissolved or mixed into a given space." },
    { name: "Reaction Rate", subject: "chemistry", about: "How fast a reaction uses things up or makes them.", rests_on: ["Concentration"] },
    { name: "Chemical Equilibrium", subject: "chemistry", about: "When a reaction and its reverse run at the same speed, so the amounts hold steady.", rests_on: ["Reaction Rate"] },
    { name: "Enthalpy", subject: "chemistry", about: "The heat a reaction takes in or gives out at steady pressure." },
    { name: "Gibbs Free Energy", subject: "chemistry", about: "Says which way a reaction can go by itself.", rests_on: ["Chemical Equilibrium", "Enthalpy"] },
  ],
  steps: [
    {
      text: "Each dot is a particle. **A** can turn into **B**, and **B** can turn back into **A**. We start with only A.\n\nAt first the lines on the graph move quickly. Then they bend, and go flat.",
      show: [flask("set_temperature", { kelvin: 340 }), flask("set_catalyst", { on: false }), flask("set_reversible", { on: true }), flask("set_start", { concentration: 1 }), flask("run")],
      ask: {
        kind: "predict",
        prompt: "Once the lines are flat, what are the particles doing?",
        options: ["Nothing: the reaction has stopped", "A keeps turning into B, and B back into A, at the same speed", "Only B is turning back into A"],
        answer: "A keeps turning into B, and B back into A, at the same speed",
        trap: "Nothing: the reaction has stopped",
      },
      right: { text: "Right. Both directions are still running. For every A that becomes a B, a B becomes an A, so the totals don't change.", show: [flask("annotate", { text: "Still busy, both ways" })] },
      mixedUp: { text: "It looks that way, but watch single particles: they keep changing. For every A that becomes a B, a B becomes an A. The **amounts** have stopped changing. The reaction hasn't stopped.", show: [flask("annotate", { text: "Still busy, both ways" })] },
      wrong: { text: "Both directions keep running, at the same speed. For every A that becomes a B, a B becomes an A, so the totals don't change.", show: [flask("annotate", { text: "Still busy, both ways" })] },
    },
    {
      text: "Look where the two lines settled. There's far more B than A.",
      ask: {
        kind: "mcq",
        prompt: "So what exactly is equal at equilibrium?",
        options: ["The amounts of A and B", "The speeds of the two directions", "Both of those"],
        answer: "The speeds of the two directions",
      },
      right: { text: "Yes. The **speeds** match, not the amounts. Here each A changes much more readily than each B, so it takes a lot of B to keep up." },
      wrong: { text: "It's the **speeds**. The amounts can be very different, and here they are. Each A changes much more readily than each B, so it takes a lot of B for the way back to keep up." },
    },
    {
      text: "Here it is again, settling down. Once the lines are flat, let's disturb it.",
      show: [flask("set_start", { concentration: 1 }), flask("run")],
      ask: {
        kind: "predict",
        prompt: "I'm about to drop in more A. What will happen?",
        options: ["Nothing: the reaction is over", "All of it turns into B", "Some of it turns into B, until the two speeds match again"],
        answer: "Some of it turns into B, until the two speeds match again",
        trap: "Nothing: the reaction is over",
      },
      right: { text: "Yes. More A means A turns into B faster than B turns back. That goes on until there is enough extra B to even it out, at a new balance.", show: [flask("add_reactant", { amount: 0.6 })] },
      mixedUp: { text: "Watch the lines: they move at once. The reaction was never over. More A means A turns into B faster than B turns back, until a new balance is reached.", show: [flask("add_reactant", { amount: 0.6 })] },
      wrong: { text: "Some of it does, not all. As B builds up, B turns back faster too, and the two speeds meet again at a new balance.", show: [flask("add_reactant", { amount: 0.6 })] },
    },
    {
      text: "Last one, away from the lab. A sealed bottle of fizzy water has stood on a shelf for a month. The amount of gas dissolved in the water no longer changes.",
      ask: {
        kind: "mcq",
        prompt: "What is the gas doing?",
        options: ["Leaving the water and dissolving back in, equally fast", "Nothing: everything has settled", "Slowly leaving the water until none is left in it"],
        answer: "Leaving the water and dissolving back in, equally fast",
        trap: "Nothing: everything has settled",
      },
      right: { text: "Exactly the same idea. It's busy in both directions, and nothing seems to change. Open the cap and gas escapes: now more leaves the water than comes back, and it goes flat." },
      mixedUp: { text: "It only looks settled. Gas leaves the water all the time, and just as much dissolves back in. That's why opening the cap makes it fizz: the gas above escapes, and the way back can't keep up." },
      wrong: { text: "In a sealed bottle it has nowhere to go, so the gas above the water dissolves back in as fast as it leaves. Open the cap and that balance breaks, which is why it goes flat." },
    },
  ],
  end: "**Equilibrium isn't stillness. It's two changes that cancel out.**\n\nThat's why you can push it: add something, take something away or change the temperature, and it moves to a new balance.",
};

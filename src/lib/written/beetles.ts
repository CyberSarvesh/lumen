import type { Show, WrittenLesson } from "./types";

const lab = (action: string, args: Record<string, unknown> = {}): Show => ({ on: "selection_lab", action, args });
/** The fire has been: dark ground, and the first beetles still on it. */
const burnt = [lab("set_birds", { on: true }), lab("set_variety", { on: true }), lab("set_ground", { shade: "dark" })];

export const beetles: WrittenLesson = {
  id: "nobody-changed",
  idea: "natural-selection",
  ideaName: "Natural Selection",
  subject: "biology",
  title: "Who changed?",
  minutes: 5,
  mixUp: "Living things change because they need to.",
  ideas: [
    { name: "DNA", subject: "biology", about: "The long molecule that holds the instructions a cell is built from." },
    { name: "Genetics & Inheritance", subject: "biology", about: "How features pass from parents to their young.", rests_on: ["DNA"] },
    { name: "Natural Selection", subject: "biology", about: "The ones that happen to suit a place leave more young, so what helped them becomes common.", rests_on: ["Genetics & Inheritance"] },
  ],
  steps: [
    {
      text: "Beetles live on pale ground, and birds hunt them by sight. Most of the beetles are light. Then a fire leaves the ground **dark**, and it stays dark. Now the light ones are easy to see.\n\nThirty generations later, most of the beetles are dark.",
      ask: {
        kind: "mcq",
        prompt: "How did that happen?",
        options: ["The darker ones were caught less, and left more young", "The beetles turned darker, because they had to", "The light ones learned to hide"],
        answer: "The darker ones were caught less, and left more young",
        trap: "The beetles turned darker, because they had to",
      },
      right: { text: "Yes. Watch it happen. A white dot marks a beetle that was here from the start. **None of them ever changes colour.** They are caught, one after another, and the gaps fill with young that take after whoever is left.", show: [...burnt, lab("pass_generations", { count: 30 })] },
      mixedUp: { text: "It is easy to put it that way. But watch the beetles themselves. A white dot marks one that was here from the start. **None of them ever changes colour**, however much it would help. They are caught, one after another, and the gaps fill with young that take after whoever is left.", show: [...burnt, lab("pass_generations", { count: 30 })] },
      wrong: { text: "These beetles can't hide, and there is a simpler way. Watch. A white dot marks a beetle that was here from the start. **None of them ever changes colour.** They are caught, one after another, and the gaps fill with young that take after whoever is left.", show: [...burnt, lab("pass_generations", { count: 30 })] },
    },
    {
      text: "Now the same dark ground and the same birds. But this time all the beetles are **exactly alike**, and their young are perfect copies. They need to be dark just as badly.",
      show: [lab("set_variety", { on: false })],
      ask: {
        kind: "predict",
        prompt: "What will thirty generations do?",
        options: ["They turn dark, only more slowly", "They turn dark just as fast", "They stay as light as they are"],
        answer: "They stay as light as they are",
      },
      right: { text: "Right. Birds take most of them every time, and still nothing changes. Needing something doesn't make it appear. There has to be a **difference** for the birds to act on.", show: [lab("pass_generations", { count: 30 })] },
      wrong: { text: "Nothing changes at all. Birds take most of them every time, but the young are the same as their parents. Needing something doesn't make it appear. There has to be a **difference** for the birds to act on.", show: [lab("pass_generations", { count: 30 })] },
    },
    {
      text: "In the first run, beetles ended up darker than any that were there at the start. So new shades did come from somewhere.",
      ask: {
        kind: "mcq",
        prompt: "Where from?",
        options: ["Parents passed on the dark they were wishing for", "Young differ a little from their parents, at random", "Soot from the ground rubbed off on them"],
        answer: "Young differ a little from their parents, at random",
      },
      right: { text: "Yes. Some young were a little darker, and just as many a little lighter. Those small changes don't aim anywhere. It is the birds that made one kind last." },
      wrong: { text: "Colour that rubs off isn't handed down, and neither is a wish. Young differ a little from their parents at random: some darker, just as many lighter. Those small changes don't aim anywhere. It is the birds that made one kind last." },
    },
    {
      text: "Last one, from real life. A shampoo used to kill head lice very well. After years of use, in many places it hardly works any more.",
      ask: {
        kind: "mcq",
        prompt: "What happened?",
        options: ["The lice got used to it", "The shampoo lost its strength", "A few lice could survive it from the start, and theirs are the lice we have now"],
        answer: "A few lice could survive it from the start, and theirs are the lice we have now",
        trap: "The lice got used to it",
      },
      right: { text: "Yes. The shampoo did what the birds did. It removed the ones it worked on, and left the rest to have young." },
      mixedUp: { text: "No louse toughened up. The ones it worked on died, and the few that could already survive it had young, who could too. The shampoo did what the birds did." },
      wrong: { text: "A new bottle works no better. The lice it worked on died, and the few that could already survive it had young, who could too. The shampoo did what the birds did." },
    },
  ],
  end: "**No beetle changed. The population did.** It takes three things: differences, young that take after their parents, and some of them leaving more young than others. Nobody has to want anything. This was a small model: real beetles have two parents, and a colour that depends on many genes.",
};

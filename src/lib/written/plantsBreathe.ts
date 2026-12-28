import type { Show, WrittenLesson } from "./types";

const cell = (action: string, args: Record<string, unknown> = {}): Show => ({ on: "cell_explorer", action, args });

export const plantsBreathe: WrittenLesson = {
  id: "plants-respire-too",
  idea: "cellular-respiration",
  ideaName: "Cellular Respiration",
  subject: "biology",
  title: "Plants respire too",
  minutes: 5,
  mixUp: "Plants photosynthesise instead of respiring.",
  ideas: [
    { name: "Cell", subject: "biology", about: "The smallest unit that is alive." },
    { name: "Molecules of Life", subject: "biology", about: "Carbohydrates, lipids, proteins and nucleic acids: what living things are built from." },
    { name: "ATP", subject: "biology", about: "The small molecule cells spend to get work done.", rests_on: ["Molecules of Life"] },
    { name: "Enzymes", subject: "biology", about: "Proteins that speed up one reaction each.", rests_on: ["Molecules of Life"] },
    { name: "Cellular Respiration", subject: "biology", about: "Breaking down sugar, usually with oxygen, to make ATP.", rests_on: ["Cell", "Enzymes", "ATP"] },
    { name: "Photosynthesis", subject: "biology", about: "Using light to build sugar from carbon dioxide and water.", rests_on: ["Cell", "ATP"] },
  ],
  steps: [
    {
      text: "This is a plant cell. The part lit up is a **chloroplast**. It catches light and uses it to build sugar: photosynthesis.\n\nAnimal cells can't do that. They get sugar from food, and break it down for energy in **mitochondria**. That's respiration.",
      show: [cell("set_cell", { cell: "plant" }), cell("select_part", { part: "chloroplast" })],
      ask: {
        kind: "mcq",
        prompt: "Does the plant cell need mitochondria as well?",
        options: ["No: it has chloroplasts instead", "Yes: the sugar still has to be broken down to use its energy", "Only if it lives in the shade"],
        answer: "Yes: the sugar still has to be broken down to use its energy",
        trap: "No: it has chloroplasts instead",
      },
      right: { text: "Right, and there it is. Photosynthesis **stores** energy in sugar. Respiration gets it out again. A plant needs both.", show: [cell("select_part", { part: "mitochondrion" })] },
      mixedUp: { text: "It has both, and here is one of its mitochondria. Photosynthesis **stores** energy in sugar, but a cell can't spend sugar directly. Respiration turns it into something it can.", show: [cell("select_part", { part: "mitochondrion" })] },
      wrong: { text: "It needs them wherever it lives, and here is one. Photosynthesis **stores** energy in sugar. Respiration gets it out again.", show: [cell("select_part", { part: "mitochondrion" })] },
    },
    {
      text: "Photosynthesis needs light. Respiration doesn't.",
      ask: {
        kind: "mcq",
        prompt: "So when does a leaf respire?",
        options: ["Only at night, when photosynthesis stops", "Never: leaves only photosynthesise", "All the time, day and night"],
        answer: "All the time, day and night",
        trap: "Never: leaves only photosynthesise",
      },
      right: { text: "Yes. Living cells need energy at every moment. By day photosynthesis is usually the faster of the two, so what you notice is oxygen coming out. The respiration is still there underneath." },
      mixedUp: { text: "It respires all the time. By day photosynthesis is usually the faster of the two, so what you notice is oxygen coming out. That hides the respiration, but doesn't stop it." },
      wrong: { text: "All the time. It's easier to **notice** at night, but by day it's still going on. Photosynthesis is usually faster then, and hides it." },
    },
    {
      text: "Now go underground. A root cell sits in dark soil, and has no chloroplasts at all.",
      ask: {
        kind: "mcq",
        prompt: "Where does a root cell get its energy?",
        options: ["From sugar sent down by the leaves, broken down in its mitochondria", "From minerals in the soil", "It has no need of energy"],
        answer: "From sugar sent down by the leaves, broken down in its mitochondria",
      },
      right: { text: "Right. The leaves make the sugar, and every living cell in the plant breaks down its own share. It's why roots need air in the soil: they use its oxygen." },
      wrong: { text: "From sugar. The leaves make it and send it down, and the root's own mitochondria break it down. Minerals are building material, not fuel. It's also why roots need air in the soil." },
    },
    {
      text: "Last one. You shut a healthy pot plant in a sealed, completely dark box overnight.",
      ask: {
        kind: "predict",
        prompt: "What happens to the oxygen in the box?",
        options: ["It goes up: plants make oxygen", "It goes down: the plant uses some", "It stays the same: plants don't use oxygen"],
        answer: "It goes down: the plant uses some",
        trap: "It stays the same: plants don't use oxygen",
      },
      right: { text: "Yes. No light, so no photosynthesis and no new oxygen. But respiration carries on, and uses some up." },
      mixedUp: { text: "It goes down. Plants do use oxygen: respiration carries on in the dark, in every living cell. By day you don't notice, because photosynthesis makes more than they use." },
      wrong: { text: "It goes down. Making oxygen takes light, and there is none in the box. Respiration carries on, and uses some up." },
    },
  ],
  end: "**Photosynthesis makes the sugar. Respiration spends it.** Animals can only do the second. Plants do both, and the second one never stops.",
};

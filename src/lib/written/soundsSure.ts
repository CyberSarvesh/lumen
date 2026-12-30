import type { Show, WrittenLesson } from "./types";

const model = (action: string, args: Record<string, unknown> = {}): Show => ({ on: "next_word", action, args });

export const soundsSure: WrittenLesson = {
  id: "sounding-sure",
  idea: "hallucination",
  ideaName: "Made-Up Answers",
  subject: "ai",
  title: "Does sounding sure make it right?",
  minutes: 5,
  mixUp: "If a chatbot sounds sure, its answer is right.",
  ideas: [
    { name: "Language Model", subject: "ai", about: "Gives each possible next token a chance, based on the text so far. Writing is choosing one, adding it, and asking again." },
    { name: "Made-Up Answers", subject: "ai", about: "When a model writes something false as smoothly as something true.", rests_on: ["Language Model"] },
    { name: "Looking Things Up First (RAG)", subject: "ai", about: "Finding real pages first, and having the model write from those.", rests_on: ["Made-Up Answers"] },
  ],
  steps: [
    {
      text: "You ask a chatbot, with no web search, about a small bridge in your town. It says: *“It opened on 14 March 1932, after six years of work.”*",
      ask: {
        kind: "mcq",
        prompt: "What does the exact date tell you?",
        options: ["That it knows this one, or it would have said “around 1930”", "Nothing about whether it's right", "That it found the town's records"],
        answer: "Nothing about whether it's right",
        trap: "That it knows this one, or it would have said “around 1930”",
      },
      right: {
        text: "Right. It writes a date because sentences like this one usually have a date.\n\nHere is a very small model that works the same way. It read that the capital of Japan is Tokyo, and it says so without a “maybe”.",
        show: [model("set_temperature", { value: 0 }), model("set_text", { text: "The capital of Japan is" }), model("write", { count: 24 })],
      },
      mixedUp: {
        text: "From a person, it might. People who aren't sure tend to say “around 1930”. A model writes a date because sentences like this one usually have a date.\n\nHere is a very small model that works the same way. It read that the capital of Japan is Tokyo, and it says so without a “maybe”.",
        show: [model("set_temperature", { value: 0 }), model("set_text", { text: "The capital of Japan is" }), model("write", { count: 24 })],
      },
      wrong: {
        text: "It had no records to look in: there was no web search. It writes a date because sentences like this one usually have a date.\n\nHere is a very small model that works the same way. It read that the capital of Japan is Tokyo, and it says so without a “maybe”.",
        show: [model("set_temperature", { value: 0 }), model("set_text", { text: "The capital of Japan is" }), model("write", { count: 24 })],
      },
    },
    {
      text: "It never read a word about Brazil, whose capital is Brasília. I've set its temperature to $1$, so it doesn't always take the likeliest word.",
      show: [model("set_temperature", { value: 1 }), model("set_text", { text: "The capital of Japan is" })],
      ask: {
        kind: "predict",
        prompt: "You ask it for the capital of Brazil five times over. What do you get?",
        options: ["The same wrong city five times", "“I don't know”, five times", "Several different cities"],
        answer: "Several different cities",
      },
      right: { text: "Yes. For Japan, one word had 82%. For Brazil no city gets much more than 20%, so each time you ask, a different one may come out. And each time the sentence is just as smooth.\n\nThat gives you a trick: **ask again, in a new chat**. Answers that keep changing were guesses.", show: [model("set_text", { text: "The capital of Brazil is" })] },
      wrong: { text: "Look at the chances. For Japan, one word had 82%. For Brazil no city gets much more than 20%, so each time you ask, a different one may come out. And each time the sentence is just as smooth.\n\nThat gives you a trick: **ask again, in a new chat**. Answers that keep changing were guesses.", show: [model("set_text", { text: "The capital of Brazil is" })] },
    },
    {
      text: "Back to the bridge. You write: *“Are you sure?”* It answers: *“Yes, I'm certain. It opened on 14 March 1932.”*",
      ask: {
        kind: "mcq",
        prompt: "How much does that add?",
        options: ["Very little: that reply was written the same way", "A lot: it has checked again", "It proves that the date is wrong"],
        answer: "Very little: that reply was written the same way",
      },
      right: { text: "Right. “Yes, I'm certain” is also just a likely thing to write next. Another day it might apologise, and give you a new date with the same calm.\n\nSame answer twice isn't proof either. A mistake that many people make can come out the same every time." },
      wrong: { text: "It has nothing to check with, and the date may even be right. “Yes, I'm certain” is just a likely thing to write next. Another day it might apologise, and give you a new date with the same calm.\n\nSame answer twice isn't proof either. A mistake that many people make can come out the same every time." },
    },
    {
      text: "Last one. Your cat is ill. A chatbot tells you exactly how many milligrams of a medicine to give her, and explains why, clearly and kindly.",
      ask: {
        kind: "mcq",
        prompt: "What do you do?",
        options: ["Give it, since the answer is exact and well explained", "Ask it how sure it is, in percent", "Check the number with a vet first"],
        answer: "Check the number with a vet first",
        trap: "Give it, since the answer is exact and well explained",
      },
      right: { text: "Yes. It may well be right. But nothing in how it is written can tell you, and here a mistake would matter." },
      mixedUp: { text: "Exact and well explained is how it writes everything, right or wrong. It may well be right, but only someone who can check will know. Here a mistake would matter, so ask a vet." },
      wrong: { text: "The percentage would be written the same way as the dose. It's a hint at best. Here a mistake would matter, so check the number with someone who knows: a vet." },
    },
  ],
  end: "**How it sounds tells you how it writes, not whether it's true.** Chatbots are right very often, and that is what makes the slips easy to miss. For small things, ask again and see if the answer holds. For things that matter, find the source.",
};

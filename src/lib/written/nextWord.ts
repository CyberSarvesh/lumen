import type { Show, WrittenLesson } from "./types";

const model = (action: string, args: Record<string, unknown> = {}): Show => ({ on: "next_word", action, args });

export const nextWord: WrittenLesson = {
  id: "does-it-look-it-up",
  idea: "language-model",
  ideaName: "Language Model",
  subject: "ai",
  title: "Where a chatbot's answers come from",
  minutes: 5,
  mixUp: "A chatbot looks its answers up in a store of facts.",
  ideas: [
    { name: "Probability", subject: "maths", about: "How likely something is, from 0 (never) to 1 (certain)." },
    { name: "Tokens", subject: "ai", about: "The pieces a language model reads and writes: short words, parts of longer ones, and punctuation." },
    { name: "Language Model", subject: "ai", about: "Gives each possible next token a chance, based on the text so far. Writing is choosing one, adding it, and asking again.", rests_on: ["Probability", "Tokens"] },
    { name: "Sampling & Temperature", subject: "ai", about: "How the next token is chosen from the chances.", rests_on: ["Language Model"] },
    { name: "Made-Up Answers", subject: "ai", about: "When a model writes something false as smoothly as something true.", rests_on: ["Language Model"] },
  ],
  steps: [
    {
      text: "You ask a chatbot for the capital of Japan. At once it says **Tokyo**. Nobody typed that answer for you, and say this chatbot can't search the web.",
      ask: {
        kind: "mcq",
        prompt: "So how did it come up with the answer?",
        options: ["It found it in a store of facts, and copied it out", "It worked out which words were likely to come next", "It asked another computer that knows"],
        answer: "It worked out which words were likely to come next",
        trap: "It found it in a store of facts, and copied it out",
      },
      right: {
        text: "Yes. Here is a very small model that does just that. It read 36 short sentences, and kept only counts of which words follow which.\n\nThese are its chances for the next word. A chatbot learns from vastly more text, and uses a neural network instead of counts, but it writes in the same loop: **chances, choose one, again**.",
        show: [model("set_temperature", { value: 1 }), model("set_text", { text: "The cat sat on the" })],
      },
      mixedUp: {
        text: "It feels like that, but there is no list of facts inside to look in. Here is a very small model that works the same way. It read 36 short sentences, and kept only counts of which words follow which.\n\nThese are its chances for the next word. A chatbot learns from vastly more text, and uses a neural network instead of counts, but it writes in the same loop: **chances, choose one, again**.",
        show: [model("set_temperature", { value: 1 }), model("set_text", { text: "The cat sat on the" })],
      },
      wrong: {
        text: "It did it by itself, one word at a time. Here is a very small model that does just that. It read 36 short sentences, and kept only counts of which words follow which.\n\nThese are its chances for the next word. A chatbot learns from vastly more text, and uses a neural network instead of counts, but it writes in the same loop: **chances, choose one, again**.",
        show: [model("set_temperature", { value: 1 }), model("set_text", { text: "The cat sat on the" })],
      },
    },
    {
      text: "I've turned its **temperature** down to $0$, so it always takes the likeliest word. In a moment I'll let it finish this sentence.",
      show: [model("set_temperature", { value: 0 }), model("set_text", { text: "The girl" })],
      ask: {
        kind: "predict",
        prompt: "Can it only write sentences it has read?",
        options: ["No, it can write new ones", "Yes, it can only repeat them", "Only if they are nonsense"],
        answer: "No, it can write new ones",
      },
      right: { text: "Right. *The girl told a story about the sea* is in none of its 36 sentences. One had the girl telling a story, and another had a story about the sea. It kept what tends to follow what, not the sentences.", show: [model("write", { count: 24 })] },
      wrong: { text: "Watch: *The girl told a story about the sea.* It makes good sense, and it is in none of its 36 sentences. One had the girl telling a story, and another had a story about the sea. It kept what tends to follow what, not the sentences.", show: [model("write", { count: 24 })] },
    },
    {
      text: "Its temperature is back at $1$, so you see the chances as it counted them. It did read that the capital of Japan is Tokyo, and gives that word 82%.\n\nAtlantis is a place in a legend, and nowhere in what it read.",
      show: [model("set_temperature", { value: 1 }), model("set_text", { text: "The capital of Japan is" })],
      ask: {
        kind: "predict",
        prompt: "What will it want to write after “The capital of Atlantis is”?",
        options: ["Nothing, because it has no answer", "“unknown”", "The name of a real city"],
        answer: "The name of a real city",
      },
      right: { text: "Yes: all six words at the top are real cities, with **Paris** first. In what it read, *is* was always followed by a city.\n\nThe chances are low, so in a way it isn't sure. But once the word is written, you can't see that, and nothing in the loop asks whether it's true.\n\nChatbots are far better at this, and are trained to say when they don't know. But they can slip in the same way, and it reads just as smoothly.", show: [model("set_text", { text: "The capital of Atlantis is" })] },
      wrong: { text: "Look: all six words at the top are real cities, with **Paris** first. In what it read, *is* was always followed by a city.\n\nThe chances are low, so in a way it isn't sure. But once the word is written, you can't see that, and nothing in the loop asks whether it's true.\n\nChatbots are far better at this, and are trained to say when they don't know. But they can slip in the same way, and it reads just as smoothly.", show: [model("set_text", { text: "The capital of Atlantis is" })] },
    },
    {
      text: "Last one, from real life. Someone asks a chatbot, with no web search, for three books about a rare kind of moth. It gives three titles, with authors and years. One of them doesn't exist, and never did.",
      ask: {
        kind: "mcq",
        prompt: "What most likely happened?",
        options: ["Its store of facts has a mistake in it", "It wrote what a book title there would probably look like", "It hid the real title on purpose"],
        answer: "It wrote what a book title there would probably look like",
        trap: "Its store of facts has a mistake in it",
      },
      right: { text: "That's it. A likely title, a likely name, a likely year. It's the capital of Atlantis again, only harder to spot." },
      mixedUp: { text: "Think of Atlantis: there was no wrong entry to find, because there are no entries. It wrote a likely title, a likely name and a likely year, and together they look like a book." },
      wrong: { text: "It has nothing to hide, and no real title it is keeping back. It wrote a likely title, a likely name and a likely year, as it had *Paris* ready for Atlantis." },
    },
  ],
  end: "**It writes what is likely, which is often true, and sometimes only sounds true.** Some chatbots can search the web first. Then what they found is added to the text they go on from, and the words are still written this way. So for anything that matters, open the source.",
};

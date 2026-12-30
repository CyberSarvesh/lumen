import type { ComponentManifest } from "../types";

export const manifest: ComponentManifest = {
  id: "attention_lab",
  title: "Attention",
  subject: "ai",
  description:
    "Which other words each word of a sentence looks at, and how much: real attention arithmetic (dot products, then softmax), done twice, on small vectors set by hand. In 'The dog left the ball because it was tired', the word 'it' first finds 'tired', then the dog; swap in 'flat' and it finds the ball. Turn on 'only look back' and it can no longer see the last word, as in a chatbot. A real model learns its numbers and has many such looks at once: say so when it matters.",
  concepts: ["attention", "transformer", "embeddings", "dot-product", "context-window"],
  state: { sentence: "The dog left the ball because it was tired", word: "it", look: 2, onlyBack: false, looksMostAt: [{ word: "dog", share: 0.9 }] },
  actions: {
    set_sentence: {
      args: { sentence: "string" },
      desc: "One of 'tired' (The dog left the ball because it was tired), 'flat' (the same, ending in flat), 'river' (She walked along the river to the bank), 'money' (She took some money to the bank), 'keys' (The keys to the old car are lost), 'key' (The key to the old cars is lost)",
    },
    look_from: { args: { word: "string" }, desc: "Show what this word of the sentence looks at" },
    show_look: { args: { which: "number" }, desc: "Show the first look (1) or the second (2), which knows what the first one found" },
    only_look_back: { args: { on: "boolean" }, desc: "Let words see only the ones before them, as a chatbot does while it writes" },
    annotate: { args: { text: "string" }, desc: "Show a short note under the sentence" },
  },
  events: ["word_chosen", "sentence_changed"],
};

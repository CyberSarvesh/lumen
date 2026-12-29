import type { ComponentManifest } from "../types";

export const manifest: ComponentManifest = {
  id: "next_word",
  title: "Next Word",
  subject: "ai",
  description:
    "A very small language model, running for real: it counted which words follow which in 36 short sentences (cats, dogs, the moon, capitals of eight countries), and writes by giving every word it knows a chance of coming next. See the chances, change the temperature, let it write, or pick a word yourself. Asked for the capital of a place it never read about, it still names a city. It is a stand-in for a chatbot, not one: say so when it matters.",
  concepts: ["language-model", "temperature", "hallucination", "tokens"],
  state: {
    text: "The cat sat on the",
    temperature: 1,
    likeliest: [],
    ended: false,
    copiedFromWhatItRead: null,
  },
  actions: {
    set_text: {
      args: { text: "string" },
      desc: "Start from this text (up to 12 words), e.g. 'The cat sat on the', 'The old sailor', 'The capital of Atlantis is'. Words it never read are allowed",
    },
    set_temperature: {
      args: { value: "number" },
      desc: "Set the temperature (0 to 2). 0 always takes the likeliest word, 1 uses the chances as counted, 2 evens them out",
    },
    write: {
      args: { count: "number" },
      desc: "Let it write this many words (1 to 24). It stops at the end of the sentence",
    },
    show_read: { args: { on: "boolean" }, desc: "Show or hide all the sentences it read" },
    annotate: { args: { text: "string" }, desc: "Show a short note under the chances" },
  },
  events: ["text_set", "word_picked", "sentence_finished", "param_changed"],
};

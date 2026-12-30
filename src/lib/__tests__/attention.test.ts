import { describe, expect, it } from "vitest";
import { looks, sentenceOf, SENTENCES, wanted } from "@components/attention_lab/model";

/** How much `from` looks at `to` in the second look. */
const share = (id: string, from: string, to: string, backOnly = false, look: 0 | 1 = 1) => {
  const { words } = sentenceOf(id);
  return looks(words, backOnly)[look].weights[words.lastIndexOf(from)][words.lastIndexOf(to)];
};

describe("attention", () => {
  it("shares each word's looking out, all of it", () => {
    for (const s of SENTENCES)
      for (const back of [false, true])
        for (const l of looks(s.words, back))
          l.weights.forEach((row, i) => {
            expect(row.reduce((a, b) => a + b, 0)).toBeCloseTo(1, 9);
            if (back) expect(row.slice(i + 1).every((v) => v === 0)).toBe(true);
          });
  });

  it("has every sentence paired, starting from a word in it", () => {
    for (const s of SENTENCES) {
      expect(sentenceOf(s.pair).pair).toBe(s.id);
      expect(s.from).toBeGreaterThanOrEqual(0);
    }
  });

  it("finds what “it” is by way of the word that describes it", () => {
    expect(share("tired", "it", "tired", false, 0)).toBeGreaterThan(0.8);
    expect(share("tired", "it", "dog")).toBeGreaterThan(0.8);
    expect(share("flat", "it", "ball")).toBeGreaterThan(0.8);
  });

  it("can't tell when it only looks back", () => {
    const [dog, ball] = ["dog", "ball"].map((w) => share("tired", "it", w, true));
    expect(dog / ball).toBeGreaterThan(0.7);
    expect(dog + ball).toBeGreaterThan(0.6);
    // The word that comes later can still settle it.
    expect(share("tired", "tired", "dog", true)).toBeGreaterThan(0.7);
  });

  it("goes by what fits, not by what is near", () => {
    expect(share("keys", "are", "keys")).toBeGreaterThan(0.8);
    expect(share("key", "is", "key")).toBeGreaterThan(0.8);
    expect(share("river", "bank", "river")).toBeGreaterThan(0.8);
    expect(share("money", "bank", "money")).toBeGreaterThan(0.8);
  });

  it("can say what a word is after", () => {
    for (const s of SENTENCES) for (const l of looks(s.words, false)) for (const q of l.seeks) expect(wanted(q)).not.toBe("");
  });
});

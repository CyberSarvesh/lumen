import { describe, expect, it } from "vitest";
import { chances, choose, END, ended, LONGEST, READ, toText, toWords, wasRead, write } from "@components/next_word/model";
import { manifest } from "@components/next_word/manifest";
import { nextWord } from "../written/nextWord";
import { soundsSure } from "../written/soundsSure";
import { PREDICTIONS } from "../predictions";

const finish = (text: string, t = 0, random: () => number = () => 0) => write(toWords(text), LONGEST, t, random);

describe("the small language model", () => {
  it("gives chances that add up to one, at any temperature", () => {
    for (const t of [0, 0.1, 0.5, 1, 2])
      for (const text of ["", "The cat sat on the", "Zebras fly", "The capital of Atlantis is"]) {
        const c = chances(toWords(text), t);
        expect(c.reduce((a, x) => a + x.p, 0)).toBeCloseTo(1, 9);
        expect(c.every((x, i) => i === 0 || x.p <= c[i - 1].p)).toBe(true);
      }
  });

  it("evens out as the temperature rises", () => {
    const top = (t: number) => chances(toWords("The cat sat on the"), t)[0].p;
    expect(top(0)).toBe(1);
    expect(top(0.5)).toBeGreaterThan(top(1));
    expect(top(1)).toBeGreaterThan(top(2));
  });

  it("knows a name from a first word, however it is typed", () => {
    expect(toWords("the CAPITAL of japan")).toEqual(["the", "capital", "of", "Japan"]);
    expect(toWords("The cat, and Bob.")).toEqual(["the", "cat", "and", "Bob", END]);
    expect(toText(["the", "cat", END, "the", "dog"])).toBe("The cat. The dog");
  });

  it("chooses by chance", () => {
    const from = [
      { word: "a", p: 0.6 },
      { word: "b", p: 0.4 },
    ];
    expect([0, 0.59, 0.61, 0.9999999].map((u) => choose(from, u))).toEqual(["a", "a", "b", "b"]);
  });

  it("always stops, however wild", () => {
    let seed = 7;
    const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < 200; i++) {
      const w = finish("The", 2, random);
      expect(ended(w) && w.length <= LONGEST).toBe(true);
    }
  });

  it("tells a sentence it read from one it made", () => {
    for (const s of READ) expect(wasRead(toWords(s))).toBe(true);
    expect(wasRead(finish("The girl"))).toBe(false);
    expect(manifest.description).toContain(`${READ.length} short sentences`);
  });
});

describe("what the lesson and the guesses say about it", () => {
  it("holds", () => {
    const next = (text: string) => chances(toWords(text))[0];
    expect(next("The capital of Japan is").word).toBe("Tokyo");
    expect(Math.round(next("The capital of Japan is").p * 100)).toBe(82);
    expect(nextWord.steps[2].text).toContain("82%");
    const lost = chances(toWords("The capital of Atlantis is")).slice(0, 6);
    expect(lost[0].word).toBe("Paris");
    expect(lost[0].p).toBeLessThan(0.25);
    expect(lost.every((c) => READ.some((s) => s.endsWith(` is ${c.word}.`)))).toBe(true);
    // After "is" came a city every time.
    const after = READ.filter((s) => / is /.test(s)).map((s) => s.split(" is ")[1]);
    expect(after.every((w) => /^[A-Z][a-z]+\.$/.test(w))).toBe(true);
    expect(READ.join(" ")).not.toContain("Atlantis");
    expect(toText(finish("The girl"))).toBe("The girl told a story about the sea.");
    expect(JSON.stringify(nextWord)).toContain("The girl told a story about the sea");
    expect(nextWord.steps[0].right.text).toContain(`${READ.length} short sentences`);
    expect(PREDICTIONS.find((p) => p.id === "all-the-way-down")!.answer).toBe("Only one");
    expect(chances(toWords("The old sailor"), 0).filter((c) => c.p > 0)).toHaveLength(1);
  });

  it("holds in the lesson on sounding sure", () => {
    expect(toText(finish("The capital of Japan is"))).toBe("The capital of Japan is Tokyo.");
    expect(READ.join(" ")).not.toContain("Brazil");
    const c = chances(toWords("The capital of Brazil is"));
    expect(c[0].p).toBeLessThan(0.25);
    // Asked five times, the same word each time happens less than once in a hundred.
    expect(c.reduce((a, x) => a + x.p ** 5, 0)).toBeLessThan(0.01);
    expect(soundsSure.steps[1].right.text).toContain("82%");
  });
});

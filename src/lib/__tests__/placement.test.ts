import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { FullGraphResponse } from "../../types/lumen";
import { analyse, LIT, walk } from "../graphMath";
import { SUBJECT_IDS } from "../subjects";
import { LESSONS } from "../written";
import { darkMap, FIRST, HOW_MANY, levelsFrom, mixUpsIn, nextQuestion, QUESTIONS, summary, type Placed } from "../placement";

const g = darkMap((JSON.parse(readFileSync("public/demo/lumen-demo.json", "utf8")) as { graph: FullGraphResponse }).graph);
const a = analyse(g.concepts, g.edges);
const q = (idea: string) => QUESTIONS.find((x) => x.idea === idea)!;
const said = (idea: string, what: string | null, sure = true): Placed => ({ question: q(idea), said: what, sure });
const right = (idea: string, sure = true) => said(idea, q(idea).answer, sure);
const run = (answer: (idea: string) => Placed, subjects: readonly string[] = SUBJECT_IDS) => {
  const so: Placed[] = [];
  for (let n = nextQuestion(a, so, subjects); n; n = nextQuestion(a, so, subjects)) so.push(answer(n.idea));
  return so;
};

describe("the questions", () => {
  it("are about ideas on the map, and can be answered", () => {
    for (const x of QUESTIONS) {
      expect(a.byId.has(x.idea), x.idea).toBe(true);
      expect(new Set(x.options).size).toBe(3);
      expect(x.options).toContain(x.answer);
      expect(!!x.trap).toBe(!!x.mixUp);
      if (x.trap) expect(x.options.filter((o) => o !== x.answer)).toContain(x.trap);
    }
    expect(new Set(QUESTIONS.map((x) => x.idea)).size).toBe(QUESTIONS.length);
    const places = [0, 1, 2].map((i) => QUESTIONS.filter((x) => x.options.indexOf(x.answer) === i).length);
    expect(Math.min(...places)).toBeGreaterThanOrEqual(6);
  });

  it("name a mix-up in the words its lesson clears", () => {
    for (const l of LESSONS) expect(QUESTIONS.find((x) => x.idea === l.idea)?.mixUp).toBe(l.mixUp);
  });
});

describe("choosing the next one", () => {
  it("moves between subjects, and never asks what an answer has settled", () => {
    for (const answer of [(i: string) => right(i), (i: string) => said(i, null)]) {
      const so = run(answer);
      expect(so).toHaveLength(HOW_MANY);
      expect(new Set(so.slice(0, 5).map((p) => a.byId.get(p.question.idea)!.subject)).size).toBeGreaterThanOrEqual(4);
      so.forEach((p, n) => {
        for (const before of so.slice(0, n)) {
          const known = walk(a, before.question.idea, before.said === before.question.answer ? "up" : "down");
          expect(known.has(p.question.idea)).toBe(false);
        }
      });
    }
  });

  it("keeps to the subjects chosen, and stops when they run out", () => {
    const so = run((i) => said(i, null), ["biology"]);
    expect(so.length).toBeGreaterThan(1);
    expect(so.length).toBeLessThan(HOW_MANY);
    expect(so.every((p) => a.byId.get(p.question.idea)!.subject === "biology")).toBe(true);
  });
});

describe("what the answers light", () => {
  const at = (so: Placed[]) => new Map(levelsFrom(a, so).map((l) => [l.id, l.mastery]));

  it("lights an idea and what it rests on, and nothing above it", () => {
    const m = at([right("derivative")]);
    for (const id of ["derivative", "slope", "function", "limit"]) expect(m.get(id)).toBeGreaterThanOrEqual(LIT);
    expect(m.has("chain-rule")).toBe(false);
  });

  it("lights nothing on a guess, a wrong answer or not being sure", () => {
    for (const p of [right("derivative", false), said("derivative", q("derivative").trap!), said("derivative", null)])
      for (const v of at([p]).values()) expect(v).toBeLessThan(LIT);
  });

  it("takes their word about an idea over what another answer implies", () => {
    expect(at([right("chain-rule"), said("derivative", null)]).get("derivative")).toBeLessThan(0.1);
  });

  it("sees a mix-up only when they were sure", () => {
    const trap = q("acceleration").trap!;
    expect(mixUpsIn([said("acceleration", trap)])).toHaveLength(1);
    expect(mixUpsIn([said("acceleration", trap, false), said("derivative", null), right("slope")])).toEqual([]);
  });

  it("sums it up", () => {
    const all = run((i) => right(i));
    expect(summary(g, levelsFrom(a, all)).lit).toBeGreaterThan(25);
    const none = summary(g, levelsFrom(a, run((i) => said(i, null))));
    expect(none.lit).toBe(0);
    expect(none.ready).toHaveLength(3);
  });
});

describe("the first question of all", () => {
  it("lights one star when right, and marks a mix-up when not", () => {
    const { question } = FIRST;
    const lit = (said: string | null) => levelsFrom(a, [{ question, said, sure: true }]).filter((l) => l.mastery >= LIT).map((l) => l.id);
    expect(lit(question.answer)).toContain("probability");
    expect(lit(question.trap!)).toEqual([]);
    expect(mixUpsIn([{ question, said: question.trap!, sure: true }])).toHaveLength(1);
    // The rest go on from there without asking it again.
    expect(nextQuestion(a, [{ question, said: null, sure: false }], SUBJECT_IDS)!.idea).not.toBe("probability");
    expect(FIRST.right).toContain(a.byId.get(question.idea)!.name);
  });
});

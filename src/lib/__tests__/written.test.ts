import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { registeredComponents } from "@components/index";
import type { FullGraphResponse, TutorTurn } from "../../types/lumen";
import { isSubject } from "../subjects";
import { forTutor, ideaOnMap, inWritten, lessonAskedFor, LESSONS, pastIt, reply, spread, verdictOn, withIdeas, type Show } from "../written";

const sample = (JSON.parse(readFileSync("public/demo/lumen-demo.json", "utf8")) as { graph: FullGraphResponse }).graph;
const empty: FullGraphResponse = { concepts: [], edges: [], misconceptions: [], sessions: [], store_path: "" };
const actions = new Map(registeredComponents.map((c) => [c.manifest.id, c.manifest.actions]));

describe.each(LESSONS.map((l) => [l.id, l] as const))("the lesson %s", (_id, l) => {
  it("teaches an idea on the sample map, named the same there", () => {
    expect(sample.concepts.find((c) => c.id === l.idea)?.name).toBe(l.ideaName);
    expect(ideaOnMap(l, sample)?.id).toBe(l.idea);
  });

  it("brings its idea to an empty map, linked and in order", () => {
    const g = withIdeas(empty, l);
    const idea = ideaOnMap(l, g)!;
    expect(idea.name).toBe(l.ideaName);
    expect(lessonAskedFor(`Teach me ${idea.name} (\`${idea.id}\`).`)?.id).toBe(l.id);
    expect(g.concepts).toHaveLength(l.ideas.length);
    // Each rests only on ideas listed before it, so nothing goes in a circle or missing.
    l.ideas.forEach((i, n) => {
      expect(isSubject(i.subject)).toBe(true);
      for (const r of i.rests_on ?? []) expect(l.ideas.slice(0, n).map((x) => x.name)).toContain(r);
    });
    expect(g.edges).toHaveLength(l.ideas.flatMap((i) => i.rests_on ?? []).length);
    expect(withIdeas(sample, l)).toBe(sample);
  });

  it("asks questions that can be answered", () => {
    expect(l.steps.length).toBeGreaterThanOrEqual(3);
    for (const { ask, mixedUp } of l.steps) {
      expect(new Set(ask.options).size).toBe(ask.options.length);
      expect(ask.options).toContain(ask.answer);
      if (ask.trap) {
        expect(ask.options).toContain(ask.trap);
        expect(ask.trap).not.toBe(ask.answer);
      }
      expect(!!mixedUp).toBe(!!ask.trap);
    }
    expect(l.steps[0].ask.trap).toBeTruthy();
    expect(l.steps.at(-1)!.ask.trap).toBeTruthy();
    // The right answer isn't always in the same place.
    expect(new Set(l.steps.map((s) => s.ask.options.indexOf(s.ask.answer))).size).toBeGreaterThan(1);
  });

  it("only does what its instruments can do", () => {
    const shows: Show[] = l.steps.flatMap((s) => [s, s.right, s.wrong, ...(s.mixedUp ? [s.mixedUp] : [])]).flatMap((s) => s.show ?? []);
    expect(shows.length).toBeGreaterThan(0);
    for (const s of shows) {
      const spec = actions.get(s.on)?.[s.action];
      expect(spec, `${s.on} ${s.action}`).toBeTruthy();
      for (const a of Object.keys(s.args ?? {})) expect(Object.keys(spec!.args)).toContain(a);
    }
  });
});

describe("the first few to pick from", () => {
  it("come from every subject before any comes twice", () => {
    const five = spread(LESSONS, 5);
    expect(new Set(five.map((l) => l.subject)).size).toBe(5);
    expect(five[0]).toBe(LESSONS[0]);
    expect(new Set(spread(LESSONS, 99)).size).toBe(LESSONS.length);
    expect(spread([], 3)).toEqual([]);
  });
});

describe("running a lesson", () => {
  const l = LESSONS[0];
  const turn = (step: number, correct?: boolean): TutorTurn => ({
    id: `t${step}`,
    role: "assistant",
    text: "",
    tools: [],
    timestamp: "",
    written: { lesson: l.id, step },
    checkCard: { id: `c${step}`, concept_id: l.idea, kind: "mcq", prompt: "", answered: correct !== undefined, correct },
  });

  it("answers each kind of answer in its own way", () => {
    const { ask, right, mixedUp, wrong } = l.steps[0];
    const said = (a: string, unsure = false) => reply(l, 0, verdictOn(l, 0, a, unsure)).text;
    expect(said(ask.answer)).toBe(right.text);
    expect(said(ask.trap!)).toBe(mixedUp!.text);
    expect(said("something else")).toBe(wrong.text);
    expect(said("I'm not sure yet", true)).toContain(wrong.text);
  });

  it("clears the mix-up only after the last two answers are right", () => {
    expect(pastIt(l, [turn(0, false), turn(1, false), turn(2, true), turn(3, true)])).toBe(true);
    expect(pastIt(l, [turn(0, true), turn(1, true), turn(2, false), turn(3, true)])).toBe(false);
    expect(pastIt(l, [turn(0, true), turn(1, true), turn(2, true), turn(3)])).toBe(false);
    expect(pastIt(l, [turn(2, true), turn(3, true)])).toBe(false);
  });

  it("knows when it is being asked for", () => {
    expect(lessonAskedFor("Teach me Derivative (`derivative`).")?.id).toBe(l.id);
    expect(lessonAskedFor("Teach me Derivative.")?.id).toBe(l.id);
    expect(lessonAskedFor('Help me fix my misconception about Derivative (`derivative`): "it is the height"')?.id).toBe(l.id);
    expect(lessonAskedFor("Teach me Chain Rule (`chain-rule`).")).toBeUndefined();
    expect(lessonAskedFor("Teach me about the derivative of sin")).toBeUndefined();
    expect(lessonAskedFor("Quiz me on Derivative (`derivative`).")).toBeUndefined();
  });

  it("tells the tutor what was taught, once", () => {
    const you = { ...turn(0), id: "u", role: "user" as const, text: "why?", written: undefined, checkCard: undefined };
    const open = forTutor([{ ...turn(1), checkCard: { ...turn(1).checkCard!, prompt: "Which?", options: ["a", "b"] } }]);
    expect(open).toContain(l.title);
    expect(open).toContain("don't give the answer away");
    const done = forTutor([{ ...turn(1, false), checkCard: { ...turn(1, false).checkCard!, answerGiven: "a" } }]);
    expect(done).toContain('I answered "a", which was not right');
    expect(done.split("\n").at(-1)).toBe("[Ready-made lesson] My question:");
    expect(forTutor([turn(1, true), you])).toBe("");
    expect(forTutor([you])).toBe("");
  });

  it("is over once the talk goes on after its end", () => {
    const end = { ...turn(4), checkCard: undefined };
    const you = { ...end, id: "u", role: "user" as const, written: undefined };
    expect(inWritten([turn(3, true), end])?.done).toBe(true);
    expect(inWritten([turn(3, true), end, you])).toBeNull();
    // A question asked half way doesn't end it.
    expect(inWritten([{ ...turn(1), written: { lesson: l.id, step: 1, answered: true } }, you])?.next).toBe(2);
  });

  it("knows where a lesson has got to", () => {
    expect(inWritten([])).toBeNull();
    expect(inWritten([turn(1)])).toMatchObject({ step: 1, done: false });
    expect(inWritten([turn(1, true), { ...turn(1), checkCard: undefined, written: { lesson: l.id, step: 1, answered: true } }])?.next).toBe(2);
    expect(inWritten([turn(3, true), { ...turn(4), checkCard: undefined }])?.done).toBe(true);
  });
});

describe("not giving it away", () => {
  // These say on their own face what the first question asks.
  it("keeps instruments that answer the first question off the page until it is answered", () => {
    for (const id of ["what-a-wave-carries", "nobody-changed", "does-it-look-it-up", "sounding-sure"]) expect(LESSONS.find((l) => l.id === id)!.steps[0].show ?? []).toEqual([]);
  });
});

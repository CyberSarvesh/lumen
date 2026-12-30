// "See what it can draw": examples of the drawings a tutor puts in its replies,
// to turn and play with. Written ahead of time, so they need no AI model.
// Each has a link of its own: #draw/molecule/caffeine.

export interface Example {
  id: string;
  name: string;
  /** What someone would ask to get it. */
  ask: string;
  /** The drawing, as a tutor writes it (data/drawings.md). */
  draw: Record<string, unknown>;
}

export interface Kind {
  id: string;
  name: string;
  subject: string;
  /** What to try, in a line. */
  about: string;
  examples: Example[];
  /** A box to make one of your own. */
  own?: { label: string; placeholder: string; make: (text: string) => Record<string, unknown> };
}

const molecule = (id: string, name: string, ask: string): Example => ({ id, name, ask, draw: { type: "molecule", name: name.toLowerCase() } });

export const GALLERY: readonly Kind[] = [
  {
    id: "molecule",
    name: "Molecules",
    subject: "chemistry",
    about: "Drag it round. The shape, the angles and the polarity are worked out from its electrons.",
    examples: [
      molecule("water", "Water", "Why is water bent?"),
      molecule("caffeine", "Caffeine", "What does caffeine look like?"),
      molecule("benzene", "Benzene", "Why is benzene flat?"),
      molecule("carbon-dioxide", "Carbon dioxide", "Why isn't carbon dioxide polar?"),
      molecule("glucose", "Glucose", "Show me a glucose molecule."),
    ],
    own: { label: "Another one", placeholder: "ammonia, aspirin, ethanol…", make: (name) => ({ type: "molecule", name }) },
  },
  {
    id: "surface",
    name: "3D graphs",
    subject: "maths",
    about: "Drag it round, then move the point and watch the slope each way.",
    examples: [
      { id: "saddle", name: "Saddle", ask: "Draw z = x² − y² in 3D.", draw: { type: "surface", z: "x^2 - y^2", point: [1, 0.5] } },
      { id: "hill", name: "Hill", ask: "Which way is steepest up this hill?", draw: { type: "surface", z: "a*exp(-x^2 - y^2)", point: [0.6, -0.8], sliders: [{ name: "a", min: 0.5, max: 3, value: 2, label: "height" }] } },
      { id: "ripples", name: "Ripples", ask: "Show me ripples on a pond as a graph.", draw: { type: "surface", z: "sin(3*sqrt(x^2 + y^2) - p)/(1 + x^2 + y^2)", x: [-4, 4], sliders: [{ name: "p", min: 0, max: 6.28, value: 0, label: "time" }] } },
      { id: "cross", name: "Cross product", ask: "What is a cross product, in space?", draw: { type: "surface", vectors: [{ to: [1, 2, 0], label: "a" }, { to: [0, 1, 3], label: "b" }], cross: true } },
      { id: "helix", name: "Helix", ask: "Draw a helix.", draw: { type: "surface", curve: { x: "cos(t)", y: "sin(t)", z: "t/6" }, t: [0, 18.85] } },
    ],
    own: { label: "Your own: z =", placeholder: "x*y, sin(x) + cos(y)…", make: (z) => ({ type: "surface", z }) },
  },
  {
    id: "matrix",
    name: "Matrices",
    subject: "maths",
    about: "Watch the plane move, then drag the tip of an arrow to change the matrix.",
    examples: [
      { id: "stretch", name: "Eigenvectors", ask: "What do eigenvectors look like?", draw: { type: "matrix", matrix: [[2, 1], [1, 2]], eigen: true } },
      { id: "turn", name: "Quarter turn", ask: "Which matrix turns the plane?", draw: { type: "matrix", matrix: [[0, -1], [1, 0]], vector: [2, 1] } },
      { id: "shear", name: "Shear, then turn", ask: "Why does the order of matrices matter?", draw: { type: "matrix", matrix: [[1, 1], [0, 1]], then: [[0, -1], [1, 0]] } },
      { id: "flat", name: "Squashed flat", ask: "What does a determinant of 0 mean?", draw: { type: "matrix", matrix: [[1, 2], [0.5, 1]], eigen: true } },
    ],
  },
  {
    id: "forces",
    name: "Forces",
    subject: "physics",
    about: "Move the sliders. Friction only pushes as hard as it has to, until it can't hold any more.",
    examples: [
      { id: "slope", name: "On a slope", ask: "When does a block start to slide?", draw: { type: "forces", setup: "slope", object: "block", angle: 20, mass: 2, mu: 0.5 } },
      { id: "push", name: "Pushing a crate", ask: "How hard do I have to push a crate?", draw: { type: "forces", setup: "flat", object: "crate", mass: 10, mu: 0.3, push: 20 } },
      { id: "ropes", name: "Two ropes", ask: "Which rope pulls harder?", draw: { type: "forces", setup: "hanging", object: "sign", mass: 5, ropes: [30, 60] } },
    ],
  },
  {
    id: "simulation",
    name: "Things that move",
    subject: "physics",
    about: "Change a slider while it runs.",
    examples: [
      {
        id: "pendulum",
        name: "Pendulum",
        ask: "Does a longer pendulum swing more slowly?",
        draw: {
          type: "simulation",
          view: { x: [-2.2, 2.2], y: [-2.4, 0.4] },
          vars: { a: 0.8, w: 0 },
          rules: { a: "w", w: "-9.8/L*sin(a)" },
          params: [{ name: "L", min: 0.5, max: 2, value: 1.5, label: "length" }],
          draw: [
            { shape: "line", x1: 0, y1: 0, x2: "L*sin(a)", y2: "-L*cos(a)" },
            { shape: "circle", x: "L*sin(a)", y: "-L*cos(a)", r: 0.15 },
          ],
        },
      },
      { id: "gas", name: "A hot gas", ask: "What does temperature do to a gas?", draw: { type: "particles", box: [10, 6], groups: [{ n: 70, speed: 2, color: "blue" }], sliders: [{ name: "temperature", min: 0.3, max: 3, value: 1 }] } },
      { id: "epidemic", name: "An epidemic", ask: "How does a disease spread?", draw: { type: "grid", rule: "epidemic", size: [56, 32] } },
    ],
  },
  {
    id: "circuit",
    name: "Circuits and fields",
    subject: "physics",
    about: "Press the switch, or drag a charge.",
    examples: [
      {
        id: "bulb",
        name: "A bulb",
        ask: "Draw a circuit with a battery, a switch and a bulb.",
        draw: {
          type: "circuit",
          nodes: { a: [0, 0], b: [4, 0], c: [4, 2.5], d: [0, 2.5] },
          parts: [
            { kind: "battery", a: "d", b: "a", v: 9 },
            { kind: "resistor", a: "a", b: "b", r: "R" },
            { kind: "bulb", a: "b", b: "c", r: 40 },
            { kind: "switch", a: "c", b: "d", closed: true },
          ],
          ground: "a",
          params: [{ name: "R", min: 1, max: 200, value: 20 }],
        },
      },
      { id: "charges", name: "Two charges", ask: "What is the field between two charges?", draw: { type: "field", charges: [{ x: -2, y: 0, q: 1 }, { x: 2, y: 0, q: -1 }], x: [-6, 6], y: [-4, 4] } },
    ],
  },
  {
    id: "steps",
    name: "Step by step",
    subject: "ai",
    about: "Go one step at a time, or let it run.",
    examples: [
      { id: "quicksort", name: "Quicksort", ask: "How does quicksort work?", draw: { type: "steps", algorithm: "quick", values: [7, 3, 9, 1, 5, 8, 2] } },
      { id: "search", name: "Binary search", ask: "How does binary search find a number so quickly?", draw: { type: "steps", algorithm: "binary", values: [2, 5, 8, 12, 16, 23, 38], target: 23 } },
      { id: "dice", name: "Two dice", ask: "Which total comes up most with two dice?", draw: { type: "trials", experiment: "dice", n: 2 } },
    ],
  },
];

export interface Place {
  kind: Kind;
  example: Example;
}

/** Where a link points: "#draw", "#draw/matrix" or "#draw/matrix/turn". Null when it is no link of ours. */
export function placeOf(hash: string): Place | null {
  const [page, k, e] = hash.replace(/^#/, "").split("/");
  if (page !== "draw") return null;
  const kind = GALLERY.find((x) => x.id === k) ?? GALLERY[0];
  return { kind, example: kind.examples.find((x) => x.id === e) ?? kind.examples[0] };
}
export const linkTo = ({ kind, example }: Place) => `#draw/${kind.id}/${example.id}`;

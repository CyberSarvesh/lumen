// Step-by-step: any process shown one step at a time, with a note for each
// step. Built-in algorithms (bubble, insertion, selection, merge and quick
// sort; binary search; breadth-first, depth-first and shortest-path search)
// make their own steps. Or "custom": the tutor writes the frames itself, for
// anything that can be shown as a row of numbers or a network (a neural net
// passing numbers forward, long division, a protocol...).

import { makeRng } from "./rng";
import { num } from "./looseJson";

export type Mark = "compare" | "swap" | "pivot" | "done" | "found" | "range" | "write";
export type NodeState = "current" | "visited" | "frontier" | "path" | "goal";
const MARKS: Mark[] = ["compare", "swap", "pivot", "done", "found", "range", "write"];
const NODE_STATES: NodeState[] = ["current", "visited", "frontier", "path", "goal"];

export interface StepFrame {
  note: string;
  values?: number[];
  marks?: Record<number, Mark>;
  nodes?: Record<string, NodeState>;
  labels?: Record<string, string>;
  edges?: Record<string, "tree" | "path" | "current">;
}
export interface StepsSpec {
  type: "steps";
  title?: string;
  mode: "bars" | "graph";
  algorithm: string;
  frames: StepFrame[];
  graph: { nodes: string[]; edges: { a: string; b: string; w: number | null }[]; directed: boolean } | null;
}

type Loose = Record<string, unknown>;
const isObj = (v: unknown): v is Loose => typeof v === "object" && v !== null && !Array.isArray(v);
const str = (v: unknown, d = ""): string => (typeof v === "string" ? v : typeof v === "number" ? String(v) : d);

export const STEP_LIMITS = { values: 40, frames: 2500, nodes: 24, edges: 60 };
const ALGOS: Record<string, string> = {
  bubble: "bubble", bubblesort: "bubble",
  insertion: "insertion", insertionsort: "insertion",
  selection: "selection", selectionsort: "selection",
  merge: "merge", mergesort: "merge",
  quick: "quick", quicksort: "quick",
  binary: "binary", binarysearch: "binary",
  bfs: "bfs", breadthfirst: "bfs", breadthfirstsearch: "bfs",
  dfs: "dfs", depthfirst: "dfs", depthfirstsearch: "dfs",
  dijkstra: "dijkstra", shortestpath: "dijkstra",
  custom: "custom",
};

class Limit extends Error {}

export function normalizeSteps(raw: Loose, title?: string): StepsSpec {
  const key = str(raw.algorithm ?? raw.kind ?? raw.name, Array.isArray(raw.frames) ? "custom" : "").toLowerCase().replace(/[\s_-]/g, "");
  const algorithm = ALGOS[key];
  if (!algorithm) throw new Error('Steps needs an "algorithm" (bubble, insertion, selection, merge, quick, binary, bfs, dfs, dijkstra) or your own "frames"');

  const graphIn = readGraph(raw);
  if (algorithm === "custom") {
    const list = Array.isArray(raw.frames) ? raw.frames : [];
    if (list.length === 0) throw new Error('Custom steps need "frames": [{"note": "…", "values": [3, 1, 2]}]');
    if (list.length > STEP_LIMITS.frames) throw new Error(`Too many frames (the most is ${STEP_LIMITS.frames})`);
    // A frame without its own numbers keeps the ones before it, or the ones given once for all.
    let row = !graphIn && Array.isArray(raw.values) ? raw.values.slice(0, 60) : undefined;
    const frames = list.map((f, i) => {
      if (!isObj(f)) throw new Error(`Frame ${i + 1} should be an object like {"note": "…", "values": [1, 2]}`);
      const fr: StepFrame = { note: str(f.note ?? f.text ?? f.label) };
      if (!graphIn && Array.isArray(f.values)) row = f.values;
      const values = Array.isArray(f.values) ? f.values : row;
      if (values) {
        if (values.length > 60) throw new Error(`Frame ${i + 1} has too many values (the most is 60)`);
        fr.values = values.map((v) => num(v) ?? 0);
        const m = f.marks ?? f.mark ?? f.highlight;
        fr.marks = {};
        if (Array.isArray(m)) for (const idx of m) fr.marks[Number(idx)] = "compare";
        else if (isObj(m)) for (const [k, v] of Object.entries(m)) fr.marks[Number(k)] = MARKS.includes(v as Mark) ? (v as Mark) : "compare";
      }
      if (isObj(f.nodes)) {
        fr.nodes = {};
        for (const [k, v] of Object.entries(f.nodes)) fr.nodes[k] = NODE_STATES.includes(v as NodeState) ? (v as NodeState) : "current";
      }
      if (isObj(f.labels)) fr.labels = Object.fromEntries(Object.entries(f.labels).map(([k, v]) => [k, str(v)]));
      if (isObj(f.edges)) fr.edges = Object.fromEntries(Object.entries(f.edges).map(([k, v]) => [k, v === "path" || v === "current" ? v : "tree"])) as StepFrame["edges"];
      if (!fr.values && !fr.nodes && !fr.labels && !fr.note) throw new Error(`Frame ${i + 1} is empty`);
      return fr;
    });
    const graphMode = !!graphIn && frames.every((f) => !f.values);
    if (!graphMode && frames.every((f) => !f.values)) throw new Error('Frames need "values" (a row of numbers) or a "nodes"/"edges" network');
    return { type: "steps", title, mode: graphMode ? "graph" : "bars", algorithm, frames, graph: graphMode ? graphIn : null };
  }

  const graphAlgo = algorithm === "bfs" || algorithm === "dfs" || algorithm === "dijkstra";
  try {
    if (graphAlgo) {
      const g = graphIn ?? defaultGraph();
      const start = str(raw.start, g.nodes[0]);
      const goal = raw.goal !== undefined ? str(raw.goal) : null;
      if (!g.nodes.includes(start)) throw new Error(`The start "${start}" isn't one of the nodes`);
      if (goal !== null && !g.nodes.includes(goal)) throw new Error(`The goal "${goal}" isn't one of the nodes`);
      const frames = algorithm === "dijkstra" ? dijkstra(g, start, goal) : search(g, start, goal, algorithm === "bfs");
      return { type: "steps", title, mode: "graph", algorithm, frames, graph: g };
    }
    let values = Array.isArray(raw.values) ? raw.values.map((v) => num(v)).filter((v): v is number => v !== null) : [];
    if (values.length === 0) {
      const n = Math.min(STEP_LIMITS.values, Math.max(4, Math.round(num(raw.n) ?? 9)));
      const r = makeRng(Math.round(num(raw.seed) ?? 4));
      values = Array.from({ length: n }, () => 1 + Math.floor(r() * 20));
    }
    if (values.length > STEP_LIMITS.values) throw new Error(`Too many values (the most is ${STEP_LIMITS.values})`);
    if (values.length < 2) throw new Error("Give at least two values");
    let frames: StepFrame[];
    switch (algorithm) {
      case "bubble": frames = bubble(values); break;
      case "insertion": frames = insertion(values); break;
      case "selection": frames = selection(values); break;
      case "merge": frames = mergeSort(values); break;
      case "quick": frames = quick(values); break;
      default: frames = binary(values, num(raw.target) ?? values[Math.floor(values.length * 0.7)]);
    }
    return { type: "steps", title, mode: "bars", algorithm, frames, graph: null };
  } catch (e) {
    if (e instanceof Limit) throw new Error(`This takes more than ${STEP_LIMITS.frames} steps to show. Use fewer values.`);
    throw e;
  }
}

function readGraph(raw: Loose): StepsSpec["graph"] {
  const nodesIn = Array.isArray(raw.nodes) ? raw.nodes : [];
  const edgesIn = Array.isArray(raw.edges) ? raw.edges : [];
  if (nodesIn.length === 0 && edgesIn.length === 0) return null;
  const nodes: string[] = [];
  const add = (id: string) => {
    if (id && !nodes.includes(id)) {
      if (nodes.length >= STEP_LIMITS.nodes) throw new Error(`Too many nodes (the most is ${STEP_LIMITS.nodes})`);
      nodes.push(id);
    }
  };
  for (const n of nodesIn) add(isObj(n) ? str(n.id ?? n.label) : str(n));
  const edges: { a: string; b: string; w: number | null }[] = [];
  for (const e of edgesIn.slice(0, STEP_LIMITS.edges)) {
    const a = Array.isArray(e) ? str(e[0]) : isObj(e) ? str(e.from ?? e.a ?? e.source) : "";
    const b = Array.isArray(e) ? str(e[1]) : isObj(e) ? str(e.to ?? e.b ?? e.target) : "";
    const w = Array.isArray(e) ? num(e[2]) : isObj(e) ? num(e.w ?? e.weight) : null;
    if (!a || !b) continue;
    add(a);
    add(b);
    edges.push({ a, b, w });
  }
  if (nodes.length === 0) return null;
  return { nodes, edges, directed: !!raw.directed };
}

function defaultGraph(): NonNullable<StepsSpec["graph"]> {
  return {
    nodes: ["A", "B", "C", "D", "E", "F"],
    edges: [["A", "B", 4], ["A", "C", 2], ["B", "D", 5], ["C", "D", 1], ["C", "E", 7], ["D", "F", 3], ["E", "F", 2]].map(([a, b, w]) => ({ a: a as string, b: b as string, w: w as number })),
    directed: false,
  };
}

// ------------------------------------------------------------------ sorting

const push = (out: StepFrame[], f: StepFrame) => {
  if (out.length >= STEP_LIMITS.frames) throw new Limit();
  out.push(f);
};
const range = (a: number, b: number) => Array.from({ length: Math.max(0, b - a) }, (_, i) => a + i);
const allDone = (n: number): Record<number, Mark> => Object.fromEntries(range(0, n).map((i) => [i, "done" as Mark]));

function bubble(v0: number[]): StepFrame[] {
  const v = [...v0];
  const out: StepFrame[] = [];
  const n = v.length;
  push(out, { note: "Start. Bubble sort compares neighbours and swaps them if they are in the wrong order.", values: [...v] });
  const done: Record<number, Mark> = {};
  for (let pass = 0; pass < n - 1; pass++) {
    let swapped = false;
    for (let i = 0; i < n - 1 - pass; i++) {
      push(out, { note: `Compare ${v[i]} and ${v[i + 1]}.`, values: [...v], marks: { ...done, [i]: "compare", [i + 1]: "compare" } });
      if (v[i] > v[i + 1]) {
        [v[i], v[i + 1]] = [v[i + 1], v[i]];
        swapped = true;
        push(out, { note: `${v[i + 1]} is bigger, so swap them.`, values: [...v], marks: { ...done, [i]: "swap", [i + 1]: "swap" } });
      }
    }
    done[n - 1 - pass] = "done";
    if (!swapped) break;
  }
  push(out, { note: "No more swaps are needed. Sorted.", values: [...v], marks: allDone(n) });
  return out;
}

function insertion(v0: number[]): StepFrame[] {
  const v = [...v0];
  const out: StepFrame[] = [];
  push(out, { note: "Start. Insertion sort grows a sorted part on the left, one number at a time.", values: [...v], marks: { 0: "done" } });
  for (let i = 1; i < v.length; i++) {
    const key = v[i];
    let j = i - 1;
    push(out, { note: `Take ${key} and find its place among the sorted numbers on its left.`, values: [...v], marks: { ...Object.fromEntries(range(0, i).map((k) => [k, "done" as Mark])), [i]: "pivot" } });
    while (j >= 0 && v[j] > key) {
      v[j + 1] = v[j];
      push(out, { note: `${v[j]} is bigger than ${key}, so it moves right.`, values: [...v], marks: { [j + 1]: "write", [j]: "compare" } });
      j--;
    }
    v[j + 1] = key;
    push(out, { note: `Put ${key} here.`, values: [...v], marks: Object.fromEntries(range(0, i + 1).map((k) => [k, k === j + 1 ? "found" : "done"])) as Record<number, Mark> });
  }
  push(out, { note: "Sorted.", values: [...v], marks: allDone(v.length) });
  return out;
}

function selection(v0: number[]): StepFrame[] {
  const v = [...v0];
  const out: StepFrame[] = [];
  const n = v.length;
  push(out, { note: "Start. Selection sort finds the smallest number and puts it first, then the next smallest, and so on.", values: [...v] });
  for (let i = 0; i < n - 1; i++) {
    let min = i;
    const done = Object.fromEntries(range(0, i).map((k) => [k, "done" as Mark]));
    for (let j = i + 1; j < n; j++) {
      push(out, { note: `Is ${v[j]} smaller than the smallest so far (${v[min]})?`, values: [...v], marks: { ...done, [min]: "pivot", [j]: "compare" } });
      if (v[j] < v[min]) min = j;
    }
    if (min !== i) {
      [v[i], v[min]] = [v[min], v[i]];
      push(out, { note: `Swap the smallest (${v[i]}) into place.`, values: [...v], marks: { ...done, [i]: "swap", [min]: "swap" } });
    }
  }
  push(out, { note: "Sorted.", values: [...v], marks: allDone(n) });
  return out;
}

function mergeSort(v0: number[]): StepFrame[] {
  const v = [...v0];
  const out: StepFrame[] = [];
  push(out, { note: "Start. Merge sort splits the list in halves, sorts each, then merges them.", values: [...v] });
  const sort = (lo: number, hi: number) => {
    if (hi - lo < 2) return;
    const mid = (lo + hi) >> 1;
    sort(lo, mid);
    sort(mid, hi);
    const left = v.slice(lo, mid);
    const right = v.slice(mid, hi);
    let i = 0;
    let j = 0;
    let k = lo;
    const span = Object.fromEntries(range(lo, hi).map((x) => [x, "range" as Mark]));
    push(out, { note: `Merge the sorted halves [${left.join(", ")}] and [${right.join(", ")}].`, values: [...v], marks: span });
    while (i < left.length || j < right.length) {
      if (j >= right.length || (i < left.length && left[i] <= right[j])) v[k] = left[i++];
      else v[k] = right[j++];
      push(out, { note: `Take the smaller front number, ${v[k]}.`, values: [...v], marks: { ...span, [k]: "write" } });
      k++;
    }
  };
  sort(0, v.length);
  push(out, { note: "Sorted.", values: [...v], marks: allDone(v.length) });
  return out;
}

function quick(v0: number[]): StepFrame[] {
  const v = [...v0];
  const out: StepFrame[] = [];
  const done: Record<number, Mark> = {};
  push(out, { note: "Start. Quick sort picks a pivot, moves smaller numbers to its left and bigger to its right, then repeats on each side.", values: [...v] });
  const sort = (lo: number, hi: number) => {
    if (lo >= hi) {
      if (lo === hi) done[lo] = "done";
      return;
    }
    const pivot = v[hi];
    push(out, { note: `Pick ${pivot} as the pivot.`, values: [...v], marks: { ...done, [hi]: "pivot" } });
    let p = lo;
    for (let i = lo; i < hi; i++) {
      push(out, { note: `Is ${v[i]} smaller than the pivot ${pivot}?`, values: [...v], marks: { ...done, [hi]: "pivot", [i]: "compare" } });
      if (v[i] < pivot) {
        if (i !== p) {
          [v[i], v[p]] = [v[p], v[i]];
          push(out, { note: `Yes: move it to the left side.`, values: [...v], marks: { ...done, [hi]: "pivot", [i]: "swap", [p]: "swap" } });
        }
        p++;
      }
    }
    [v[p], v[hi]] = [v[hi], v[p]];
    done[p] = "done";
    push(out, { note: `Put the pivot ${pivot} in its final place.`, values: [...v], marks: { ...done } });
    sort(lo, p - 1);
    sort(p + 1, hi);
  };
  sort(0, v.length - 1);
  push(out, { note: "Sorted.", values: [...v], marks: allDone(v.length) });
  return out;
}

function binary(v0: number[], target: number): StepFrame[] {
  const v = [...v0].sort((a, b) => a - b);
  const out: StepFrame[] = [];
  push(out, { note: `Binary search needs sorted numbers, so they are sorted first. Looking for ${target}.`, values: [...v] });
  let lo = 0;
  let hi = v.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const span = Object.fromEntries(range(lo, hi + 1).map((x) => [x, "range" as Mark]));
    push(out, { note: `Look at the middle of what is left: ${v[mid]}.`, values: [...v], marks: { ...span, [mid]: "compare" } });
    if (v[mid] === target) {
      push(out, { note: `${v[mid]} is the number we want. Found it at position ${mid + 1}.`, values: [...v], marks: { [mid]: "found" } });
      return out;
    }
    if (v[mid] < target) {
      push(out, { note: `${v[mid]} is too small, so throw away it and everything to its left.`, values: [...v], marks: { ...span, [mid]: "swap" } });
      lo = mid + 1;
    } else {
      push(out, { note: `${v[mid]} is too big, so throw away it and everything to its right.`, values: [...v], marks: { ...span, [mid]: "swap" } });
      hi = mid - 1;
    }
  }
  push(out, { note: `Nothing is left, so ${target} is not in the list.`, values: [...v] });
  return out;
}

// ------------------------------------------------------------------ graphs

const edgeKey = (a: string, b: string) => `${a}>${b}`;
function neighbours(g: NonNullable<StepsSpec["graph"]>, id: string): { to: string; w: number }[] {
  const out: { to: string; w: number }[] = [];
  for (const e of g.edges) {
    if (e.a === id) out.push({ to: e.b, w: e.w ?? 1 });
    else if (!g.directed && e.b === id) out.push({ to: e.a, w: e.w ?? 1 });
  }
  return out.sort((x, y) => g.nodes.indexOf(x.to) - g.nodes.indexOf(y.to));
}
const pathEdges = (parent: Record<string, string>, to: string) => {
  const edges: Record<string, "path"> = {};
  const nodes: Record<string, NodeState> = {};
  for (let c = to; parent[c]; c = parent[c]) {
    edges[edgeKey(parent[c], c)] = "path";
    edges[edgeKey(c, parent[c])] = "path";
    nodes[c] = "path";
  }
  nodes[to] = "path";
  return { edges, nodes };
};

function search(g: NonNullable<StepsSpec["graph"]>, start: string, goal: string | null, breadth: boolean): StepFrame[] {
  const out: StepFrame[] = [];
  const visited = new Set<string>();
  const parent: Record<string, string> = {};
  const state = (current?: string, frontier: string[] = []): Record<string, NodeState> => {
    const s: Record<string, NodeState> = {};
    for (const v of visited) s[v] = "visited";
    for (const f of frontier) s[f] = "frontier";
    if (current) s[current] = "current";
    if (goal) s[goal] = s[goal] ?? "goal";
    return s;
  };
  const treeEdges = () => Object.fromEntries(Object.entries(parent).flatMap(([c, p]) => [[edgeKey(p, c), "tree"], [edgeKey(c, p), "tree"]])) as StepFrame["edges"];
  const list: string[] = [start];
  const seen = new Set<string>([start]);
  push(out, { note: `Start at ${start}. ${breadth ? "Breadth-first search visits the nearest nodes first, using a queue." : "Depth-first search goes as deep as it can before backing up, using a stack."}`, nodes: state(undefined, list), edges: {} });
  while (list.length) {
    const cur = breadth ? list.shift()! : list.pop()!;
    visited.add(cur);
    push(out, { note: `Visit ${cur}.${list.length ? ` Waiting: ${list.join(", ")}.` : ""}`, nodes: state(cur, list), edges: treeEdges() });
    if (goal && cur === goal) {
      const p = pathEdges(parent, goal);
      push(out, { note: `Reached ${goal}. The path found is highlighted.`, nodes: { ...state(undefined, []), ...p.nodes }, edges: { ...treeEdges(), ...p.edges } });
      return out;
    }
    const ns = neighbours(g, cur).filter((n) => !seen.has(n.to));
    const order = breadth ? ns : [...ns].reverse();
    for (const n of order) {
      seen.add(n.to);
      parent[n.to] = cur;
      list.push(n.to);
    }
    if (ns.length) push(out, { note: `Add ${ns.map((n) => n.to).join(", ")} to the ${breadth ? "queue" : "stack"}.`, nodes: state(cur, list), edges: treeEdges() });
  }
  push(out, { note: goal ? `Nothing left, and ${goal} was not reached.` : "Every reachable node has been visited.", nodes: state(undefined, []), edges: treeEdges() });
  return out;
}

function dijkstra(g: NonNullable<StepsSpec["graph"]>, start: string, goal: string | null): StepFrame[] {
  const out: StepFrame[] = [];
  const dist: Record<string, number> = Object.fromEntries(g.nodes.map((n) => [n, Infinity]));
  dist[start] = 0;
  const done = new Set<string>();
  const parent: Record<string, string> = {};
  const labels = () => Object.fromEntries(g.nodes.map((n) => [n, dist[n] === Infinity ? "∞" : String(+dist[n].toFixed(2))]));
  const states = (cur?: string): Record<string, NodeState> => {
    const s: Record<string, NodeState> = {};
    for (const d of done) s[d] = "visited";
    for (const n of g.nodes) if (!done.has(n) && dist[n] < Infinity) s[n] = "frontier";
    if (cur) s[cur] = "current";
    if (goal && !s[goal]) s[goal] = "goal";
    return s;
  };
  const tree = () => Object.fromEntries(Object.entries(parent).flatMap(([c, p]) => [[edgeKey(p, c), "tree"], [edgeKey(c, p), "tree"]])) as StepFrame["edges"];
  push(out, { note: `Start at ${start} with distance 0. Every other distance starts as ∞. Dijkstra always takes the closest unfinished node next.`, nodes: states(), labels: labels(), edges: {} });
  for (;;) {
    let cur: string | null = null;
    for (const n of g.nodes) if (!done.has(n) && dist[n] < Infinity && (cur === null || dist[n] < dist[cur])) cur = n;
    if (cur === null) break;
    done.add(cur);
    push(out, { note: `${cur} is the closest unfinished node (distance ${dist[cur]}). Its distance is final.`, nodes: states(cur), labels: labels(), edges: tree() });
    if (goal && cur === goal) {
      const p = pathEdges(parent, goal);
      push(out, { note: `Reached ${goal}: the shortest distance is ${dist[goal]}. The path is highlighted.`, nodes: { ...states(), ...p.nodes }, labels: labels(), edges: { ...tree(), ...p.edges } });
      return out;
    }
    const notes: string[] = [];
    for (const n of neighbours(g, cur)) {
      if (done.has(n.to)) continue;
      const alt = dist[cur] + n.w;
      if (alt < dist[n.to]) {
        dist[n.to] = alt;
        parent[n.to] = cur;
        notes.push(`${n.to} → ${alt}`);
      }
    }
    if (notes.length) push(out, { note: `Update the neighbours: ${notes.join(", ")}.`, nodes: states(cur), labels: labels(), edges: tree() });
  }
  push(out, { note: "Every reachable node now has its shortest distance.", nodes: states(), labels: labels(), edges: tree() });
  return out;
}

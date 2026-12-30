// What is on screen, and how the learner's controls and the tutor's actions change it.
import { num, type Act } from "../kit";
import { dotsFor, LAYOUTS, learn, MOST_DOTS, MOST_NEURONS, MOST_PASSES, newNet, wrong, type Dot, type Layout, type Net } from "./model";

export interface Score {
  passes: number;
  seen: number;
  /** Null when there are no dots kept aside. */
  unseen: number | null;
}

export interface State {
  /** Null once the learner has started from nothing. */
  layout: Layout | null;
  dots: Dot[];
  unseen: Dot[];
  net: Net;
  /** Passes still to do. */
  left: number;
  history: Score[];
  showNew: boolean;
  note: string | null;
}

const score = (net: Net, dots: Dot[], unseen: Dot[]): Score => ({ passes: net.passes, seen: wrong(net, dots), unseen: unseen.length ? wrong(net, unseen) : null });

function untrained(s: Pick<State, "layout" | "dots" | "unseen" | "showNew" | "note">, neurons: number): State {
  const net = newNet(neurons);
  return { ...s, net, left: 0, history: [score(net, s.dots, s.unseen)] };
}

export const start = (): State => {
  const { seen, unseen } = dotsFor("sides");
  return untrained({ layout: "sides", dots: seen, unseen, showNew: false, note: null }, 4);
};

/** `dt` seconds' worth of training: slowly at first, where most of it happens. */
export function advance(s: State, dt: number): State {
  const n = Math.min(s.left, Math.max(1, Math.round(dt * (s.net.passes < 100 ? 60 : s.net.passes < 400 ? 180 : 600))));
  if (n <= 0) return s;
  const net = learn(s.net, s.dots, n);
  const left = net.passes >= MOST_PASSES || net === s.net ? 0 : s.left - n;
  return { ...s, net, left, history: [...s.history, score(net, s.dots, s.unseen)] };
}

/** The dots changed under it: it keeps what it knows, and is judged again. */
const withDots = (s: State, dots: Dot[]): State => ({ ...s, dots, history: [...s.history, score(s.net, dots, s.unseen)] });

export const act: Act<State> = (s, action, args, instant) => {
  switch (action) {
    case "place_dots": {
      const layout = LAYOUTS.find((l) => l === args.layout);
      if (!layout) return s;
      const { seen, unseen } = dotsFor(layout);
      return untrained({ ...s, layout, dots: seen, unseen }, s.net.neurons);
    }
    case "set_neurons": {
      const count = num(args.count, 0, MOST_NEURONS);
      return count === null ? s : untrained(s, Math.round(count));
    }
    case "train": {
      const passes = Math.round(num(args.passes, 1, MOST_PASSES) ?? 200);
      let next: State = { ...s, left: Math.min(passes, MOST_PASSES - s.net.passes) };
      if (instant) while (next.left > 0) next = advance(next, 0.1);
      return next;
    }
    case "stop_training":
      return { ...s, left: 0 };
    case "forget":
      return untrained(s, s.net.neurons);
    case "show_new_dots":
      return typeof args.on === "boolean" ? { ...s, showNew: args.on } : s;
    case "add_dot": {
      const [x, y] = [num(args.x, -1, 1), num(args.y, -1, 1)];
      if (x === null || y === null || s.dots.length >= MOST_DOTS) return s;
      return withDots(s, [...s.dots, { x, y, kind: args.warm === false ? 0 : 1 }]);
    }
    case "take_dot":
      return withDots(
        s,
        s.dots.filter((_, i) => i !== args.index)
      );
    case "clear_dots":
      return untrained({ ...s, layout: null, dots: [], unseen: [], showNew: false }, s.net.neurons);
    case "annotate":
      return typeof args.text === "string" ? { ...s, note: args.text } : s;
    default:
      return s;
  }
};

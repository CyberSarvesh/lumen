# Build an instrument

An instrument is something in a lesson that you can play with, and that the tutor can work while it explains: a wave, a flask, a tiny neural network. This guide makes a small one from nothing, in three files. It takes about half an hour, and you need neither Rust nor an API key.

If you want a game or a tool of your own instead, a [plugin](../plugins/README.md) is easier.

## What makes one worth having

- **It shows something words can't.** If a sentence and a picture would do, write a [lesson](ready-made-lessons.md) instead.
- **It runs for real.** The numbers come from the rule itself, not from a drawing of the answer.
- **It says what it leaves out.** One plain line, on the instrument: "No air resistance." "Set by hand."
- **It lets you be wrong.** Leave room for the thing people expect, so they can watch it not happen.

## The example

Fold a sheet of paper in half, again and again. How thick does it get? Make a folder, `components/folding_paper/`. The app finds it by itself.

### 1. What the tutor can do: `manifest.ts`

```ts
import type { ComponentManifest } from "../types";

export const manifest: ComponentManifest = {
  id: "folding_paper",
  title: "Folding Paper",
  subject: "maths",
  description: "Fold a sheet of paper in half again and again, and see how thick it gets. Each fold doubles it. Simplified: real paper gives up after about seven folds.",
  concepts: ["logarithm", "function"],
  state: { folds: 0, thicknessMm: 0.1 },
  actions: {
    fold_to: { args: { folds: "number" }, desc: "Fold it this many times in all (0 to 50)" },
    annotate: { args: { text: "string" }, desc: "Show a short note under the controls" },
  },
  events: ["folded"],
};
```

The tutor reads this to decide when to use the instrument and how, so write the descriptions for someone who can't see it. `concepts` are ids of ideas on the map; they decide which lessons offer it first.

### 2. The rule: `model.ts`

```ts
import { num, type Act } from "../kit";

export const MOST = 50;
export const SHEET = 0.1; // mm

export interface State {
  folds: number;
  note: string | null;
}

export const start = (): State => ({ folds: 0, note: null });
export const thickness = (folds: number) => SHEET * 2 ** folds;

export const act: Act<State> = (s, action, args) => {
  switch (action) {
    case "fold_to": {
      const folds = num(args.folds, 0, MOST);
      return folds === null ? s : { ...s, folds: Math.round(folds) };
    }
    case "annotate":
      return typeof args.text === "string" ? { ...s, note: args.text } : s;
    default:
      return s;
  }
};
```

No screen in here, only the rule and what each action does to the state. That makes it easy to test. The learner's controls and the tutor both go through `act`, so they can't disagree.

Three things to know:

- `num` keeps a number in range, and gives `null` for anything that isn't one. A model can send you anything.
- If something takes time to play out, `act` has a fourth argument, `instant`. When it is true, a saved lesson is being reopened: go straight to how it ended.
- If you use chance, use `makeRng` from `src/lib/rng.ts` with a seed. Then what you say about it stays true.

### 3. The screen: `FoldingPaper.tsx`

```tsx
import React, { useEffect } from "react";
import { Card, Slider, useInstrument } from "../kit";
import type { ComponentProps } from "../types";
import { act, MOST, start, thickness } from "./model";

const say = (mm: number) => (mm < 1000 ? `${mm.toFixed(1)} mm` : mm < 1e6 ? `${(mm / 1000).toFixed(1)} m` : `${Math.round(mm / 1e6).toLocaleString("en")} km`);

const FoldingPaper: React.FC<ComponentProps> = (props) => {
  const { manifest, onStateChange, onEmitEvent } = props;
  const { state, latest, does, badge } = useInstrument(props, start, act);

  // What the tutor is told is on screen.
  useEffect(() => {
    onStateChange(manifest.id, { folds: state.folds, thicknessMm: thickness(state.folds) });
  }, [state.folds, manifest.id, onStateChange]);

  return (
    <Card
      manifest={manifest}
      badge={badge}
      note={state.note}
      controls={
        <Slider
          label="Folds"
          says={String(state.folds)}
          value={state.folds}
          min={0}
          max={MOST}
          onChange={(folds) => does("fold_to", { folds })}
          onSettled={() => onEmitEvent(manifest.id, "folded", { folds: latest.current.folds })}
        />
      }
    >
      <p aria-live="polite">
        After {state.folds} folds it is <strong>{say(thickness(state.folds))}</strong> thick.
      </p>
    </Card>
  );
};

export default FoldingPaper;
```

`components/kit.tsx` has the card, sliders, buttons, readouts and an animation loop, and it takes the tutor's actions for you. Keep **one** `.tsx` file directly in the folder, since that is the one loaded. Bigger pictures go in `drawing/`.

Open `npm run dev`, start a lesson, and pick it under **Instruments**.

### 4. Something to guess

Every instrument has at least three guesses, in `src/lib/predictions.ts`. Here is one:

```ts
{
  id: "to-the-moon",
  on: "folding_paper",
  setup: [{ on: "folding_paper", action: "fold_to", args: { folds: 10 } }],
  ask: "After 10 folds it is as thick as a hand is wide, about $10$ cm. What about after 42?",
  options: ["Past the Moon", "About as high as a house", "About as high as a mountain"],
  answer: "Past the Moon",
  reveal: [{ on: "folding_paper", action: "fold_to", args: { folds: 42 } }],
  why: "Each fold doubles it, and 32 more doublings make it about four thousand million times thicker: about 440,000 km. The Moon is about 384,000 km away.",
},
```

`setup` must not give the answer away. Don't always put the right answer in the same place.

### 5. A test

Test what you claim. This is all of `src/lib/__tests__/foldingPaper.test.ts`:

```ts
import { expect, it } from "vitest";
import { act, MOST, start, thickness } from "@components/folding_paper/model";

it("doubles with each fold, and reaches the Moon by the 42nd", () => {
  expect(thickness(5)).toBe(2 * thickness(4));
  expect(thickness(42) / 1e6).toBeGreaterThan(384_400);
  expect(act(start(), "fold_to", { folds: 999 }, false).folds).toBe(MOST);
  expect(act(start(), "fold_to", { folds: "lots" }, false).folds).toBe(0);
});
```

`npm test` also checks every instrument for things that are easy to forget: a slider without a name, a drawing that only works with a mouse, a guess that asks for an action you don't have.

### 6. Say what the tutor did

When the tutor uses an action, the learner sees "Tutor fold to". Give it better words in `src/lib/shown.ts`:

```ts
case "fold_to":
  return `folded it ${num(args.folds)} times`;
```

That list is shared by all instruments, so pick an action name nobody else uses.

## Colours and layout

- Use the theme's own colours (`var(--canvas-curve)`, `var(--canvas-tangent)`, `var(--canvas-height)`, `var(--k3500)`), so it reads in all ten themes. Check a dark one and a light one.
- **Never violet.** In Lumen, violet means a mix-up.
- Don't rely on colour alone. In Tiny Network, warm dots are round and cool ones are square.
- Try it at 375 pixels wide, and with only the keyboard.

## Good ones to read

| Instrument | Worth a look for |
|---|---|
| `components/wave_lab/` | something that moves, in SVG |
| `components/chance_lab/` | chance that comes out the same each time |
| `components/tiny_network/` | a drawing you can press, with keys that do the same |
| `components/next_word/` | words instead of a picture, and saying plainly what it is not |

## Before you send it

Run `npm test` and `npm run build`. In the pull request, add a screenshot, and say where you checked the facts. [CONTRIBUTING.md](../CONTRIBUTING.md) has the rest.

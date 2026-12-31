# Contributing to Lumen

Lumen is an AI tutor that keeps a map of what you understand. Help is welcome, and you do not need to know Rust for much of it.

## ⭐ First, star the repo

**Please [star Lumen](https://github.com/CyberSarvesh/lumen) before you start. It really matters to us.** Stars help other learners and contributors find the project, and they tell us the work is worth continuing. If you like Lumen even a little, hit that star.

## Ask to be assigned first

Before you write any code, comment on the issue asking for it to be assigned to you, for example: "Can I take this? Please assign it to me." Wait until it is assigned, so two people don't do the same work. If there is no issue for your idea yet, open one and ask in it. If you can no longer work on it, say so, and it goes back to being free.

## Ways in

| You want to | You edit | You need |
|---|---|---|
| Report something wrong or confusing | [an issue](https://github.com/CyberSarvesh/lumen/issues) | nothing |
| **Share a map pack** | [`map-packs/`](map-packs/README.md), or nothing: the app makes the file | to know the topic. No code |
| **Make a plugin** | one file in [`plugins/`](plugins/README.md) | HTML and JavaScript. Nothing to build |
| Test the tutor on an answer | [`data/grading/said.json`](docs/grading.md) | to know the subject. No code |
| Fix or add ideas in a subject | `data/packs/*.cypher`, `data/seed.cypher` | to know the subject |
| **Write a ready-made lesson** | [one file of text and questions](docs/ready-made-lessons.md) | to know the topic, and copy a file |
| Add an instrument | [three files in a new folder](docs/build-an-instrument.md) | TypeScript and React |
| Add a kind of drawing | [one section of a guide](#add-a-kind-of-drawing), one reader and one picture | TypeScript and React |
| Change the app | `src/`, `src-tauri/` | TypeScript, or Rust |

A wrong fact or a wrong "you need this before that" is a real bug. Please report it even if you do not want to fix it.

For anything large, agree on the shape in the issue before writing it.

## Set up

You need Node.js 20 or newer. For the desktop app and the Rust tests you also need Rust 1.88 or newer and the [Tauri prerequisites](https://tauri.app/start/prerequisites/).

```bash
npm install
npm run dev          # the app in a browser, on sample data, no API key
npm run tauri:dev    # the desktop app
```

If port 1420 is refused on Windows, see [Troubleshooting](README.md#-troubleshooting).

In development the desktop app keeps its data inside the repository, so using it changes `data/learner.rl` and may add files under `vault/` and `notebooks/`. **Leave those out of your commits.** To keep your own data elsewhere, set `LUMEN_HOME` to another folder.

## Add or fix ideas

For a new course or topic, make a [map pack](map-packs/README.md): it is easier, and you can do it inside the app. This part is about the sample map that Lumen starts with.

Maths, physics and AI live in `data/seed.cypher`. Chemistry and biology live in `data/packs/`. An idea looks like this:

```cypher
CREATE (:Concept {
  id: 'enzymes', name: 'Enzymes', subject: 'biology',
  description: 'Catalysts, mostly proteins, that speed a reaction by lowering its activation energy and are not used up.',
  mastery: 0.15, confidence: 0.2, importance: 0.8,
  last_reviewed: '{TODAY}', next_review: '{NEXT}'
});
```

and a tie between two ideas like this:

```cypher
MATCH (a:Concept {id: 'biological-molecules'}), (b:Concept {id: 'enzymes'}) CREATE (a)-[:PREREQUISITE_OF]->(b);
```

- Use `PREREQUISITE_OF` only when the first idea is truly needed to understand the second. It decides what the tutor says is holding a learner back. Otherwise use `RELATED_TO`.
- Write the description in one or two plain sentences a learner could read.
- `mastery` and `confidence` are made-up starting scores for the sample learner.
- A change reaches new maps only. Someone who already has that subject keeps their copy. To see your change, start a new sample map with `LUMEN_HOME` set to an empty folder.
- Some tests count the ideas (`src-tauri/src/graph/packs.rs`, `start.rs` and `tools.rs`). Update the numbers you change.
- Search by meaning needs an embedding for each idea (`data/embeddings.json`). Making one needs a Gemini key; if you do not have one, say so in your pull request and it will be done for you.

## Add an instrument

An instrument is part of the app and the tutor can drive it. If you want a game, a tool or a room of your own, a [plugin](plugins/README.md) is much easier.

**[Build an instrument](docs/build-an-instrument.md)** makes a small one from start to finish. In short: a folder in `components/` is picked up automatically, and `components/wave_lab/` is a good one to copy:

| File | What it holds |
|---|---|
| `manifest.ts` | the name, the subject, the ideas it teaches, and the actions the tutor may take |
| `model.ts` | the science and the rules, as plain functions |
| `WaveLab.tsx` | the controls and the picture; bigger pictures go in `drawing/` |

Keep **one** `.tsx` file directly in the folder, since that is the one loaded; put others in `drawing/`. Test the model (see `src/lib/__tests__/waves.test.ts`), use theme colours so it reads in light and dark, and say in the instrument what it simplifies.

## Add a kind of drawing

A drawing is something the tutor can put in any reply or note, on any topic: a molecule, a circuit, a 3D graph. The tutor writes a few lines of JSON, and Lumen does the rest.

1. **The guide.** Add a section to [`data/drawings.md`](data/drawings.md): when to use it, how to write it, and an example. This is all the tutor knows, so keep it short. The first example goes along with every request, so keep that one under 400 letters.
2. **The reader and the maths**, in `src/lib/`. Turn the JSON into something exact, or say in plain words what is wrong: that message goes back to the model, which tries again. `src/lib/forces.ts` is a good one to copy.
3. **The picture**, in `src/components/`. It has to work with a mouse, with keys and on a phone.
4. **Join it up** in `src/lib/visual.ts` and `src/components/Visual.tsx`. The tests tell you what you missed.

**Never show a number the model gave you as if it were a result.** Ask it for the setting, and work the answer out. `forces` takes the mass and the slope, not the friction.

Then see whether models can use it, if you have a Gemini key. Add a request or two to [`data/grading/draw.json`](data/grading/draw.json), and run:

```bash
cargo run --manifest-path src-tauri/Cargo.toml --bin lumen-cli -- draw-check --out drawings.json
node scripts/check-drawings.mjs drawings.json
```

## No API key? Simulating is fine

You do not need a paid key to contribute. A simulated result is accepted **if you say it is simulated and show how you got it**. Never present one as a real tutor reply.

| Way | What it shows | What it cannot show |
|---|---|---|
| `npm run dev` | the app with sample data and a scripted tutor | anything from a real model or from Relate |
| A local model in [Ollama or LM Studio](README.md#-quick-start) | real replies, free, though slow on many computers | how hosted models behave |
| A test that sends the tutor's actions to your `model.ts` | that each action does the right thing | that a model chooses them well |

Valid proof is something a reviewer can check: the command you ran and its output, the test you added, or a screenshot or short clip with the steps to repeat it. A maintainer will try changes that need a real tutor before merging.

## Before you open a pull request

```bash
npm test
npm run build
npm run test:rust
```

The same checks run on every pull request. Keep a pull request to one change, and include a screenshot if it changes what people see.

## What to put in a pull request

A new pull request starts with [a template](.github/pull_request_template.md). Here is a filled one, as an example (the issue number and results are made up):

> **Punnett square lab** (title)
>
> Closes #12, which is assigned to me.
>
> **What changed:** a new instrument in `components/punnett_lab/`. Pick two parents' genes and see the expected ratios.
>
> **Why:** nothing in Lumen draws inheritance.
>
> **How I checked it:** `npm test` and `npm run build` pass. I added 6 tests for the ratios, including a cross of two carriers giving 1 : 2 : 1.
>
> **Tutor behaviour:** simulated. I have no API key, so a test sends `set_parents` and `breed` to the model. I have not seen a real model use it.
>
> **Screenshots:** light and dark theme, attached.
>
> **Limits:** one gene at a time.
>
> **Agreement:** I have read and agree to the Lumen CLA, version 1.

To try something as a new user would, set `LUMEN_HOME` to an empty folder and `LUMEN_KEYCHAIN` to any word. That copy sees none of your own map, keys or settings.

Never put an API key in code, an issue or a screenshot.

## Who owns what you make

You do. Lumen has a short [contributor agreement](CLA.md) (a CLA), and your work can be merged once you agree to it. You keep your copyright and release your work under the [MIT license](LICENSE), like the rest of Lumen. You also let Sarvesh Mohite, who runs the project, use it in any way, including in paid versions or under a different license.

To agree, write this in your pull request:

> I have read and agree to the Lumen CLA, version 1.

If you are not old enough to make a binding agreement where you live, ask a parent or guardian to read it and agree for you.

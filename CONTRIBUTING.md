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
| Fix or add ideas in a subject | `data/packs/*.cypher`, `data/seed.cypher` | to know the subject |
| Add an instrument | a new folder in `components/` | TypeScript and React |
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

A folder in `components/` is picked up automatically. `components/projectile_lab/` is a good one to copy:

| File | What it holds |
|---|---|
| `manifest.ts` | the name, the subject, the ideas it teaches, and the actions the tutor may take |
| `model.ts` | the science and the rules, as plain functions |
| `ProjectileLab.tsx` | the controls and state |
| `drawing/` | the pictures |

Keep **one** `.tsx` file directly in the folder, since that is the one loaded; put others in `drawing/`. Test the model (see `src/lib/__tests__/projectileLab.test.ts`), use theme colours so it reads in light and dark, and say in the instrument what it simplifies.

## Before you open a pull request

```bash
npm test
npm run build
npm run test:rust
```

The same checks run on every pull request. Keep a pull request to one change, and include a screenshot if it changes what people see.

Never put an API key in code, an issue or a screenshot.

By contributing you agree that your work is released under the [MIT licence](LICENSE).

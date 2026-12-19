<div align="center">

<img src="docs/media/banner.png" alt="Lumen: see what you really understand" width="100%">

**An AI tutor that remembers how your understanding is connected.**<br>
It keeps a graph of what you know, finds the idea that is really holding you back,<br>
teaches it with live instruments, and lights your map up as you learn.

[![Built on Relate](https://img.shields.io/badge/built%20on-Relate%20by%20Neo4j-018bff?style=flat-square&logo=neo4j&logoColor=white)](https://relatedb.ai)
[![Tauri 2](https://img.shields.io/badge/Tauri-2-24c8db?style=flat-square&logo=tauri&logoColor=white)](https://tauri.app)
[![Rust](https://img.shields.io/badge/Rust-1.88%2B-d6a762?style=flat-square&logo=rust&logoColor=white)](https://www.rust-lang.org)
[![React](https://img.shields.io/badge/React-19-61dafb?style=flat-square&logo=react&logoColor=white)](https://react.dev)
[![License](https://img.shields.io/badge/license-MIT-d5c4a1?style=flat-square)](LICENSE)

<br>

<img src="docs/media/demo.gif" alt="Lumen: the map lights up, a misconception casts a shadow over it, instruments run for physics, chemistry and AI, and the map relights" width="100%">

<sub>Footage of the real app, sped up. Made for the <b>Relate by Neo4j Hackathon</b>, "Context, connected".</sub>

</div>

> [!TIP]
> **For judges: see Relate running in about 30 seconds, with no build and no API key.**
>
> | | |
> |---|---|
> | **Mode** | single file, embedded in the app as a Rust library (`relate = "=1.2.0"`) |
> | **The store** | [`data/learner.rl`](data/learner.rl), committed to this repo |
> | **Look inside it** | `npm run inspect` runs four openCypher queries on a copy of the store with the [`relate` CLI](https://relatedb.ai/docs/get-started/install) ([what it prints](#the-queries-that-matter)) |
> | **Use the app** | [Quick start](#-quick-start): a browser preview with no Rust or key, or the desktop app with your own key |

---

<details>
<summary><b>📖 Contents</b></summary>

- [💡 The problem](#-the-problem)
- [✨ Features](#-features)
- [📸 A closer look](#-a-closer-look)
- [🚀 Quick start](#-quick-start)
- [⏱️ A five-minute tour](#️-a-five-minute-tour)
- [🕸️ How Lumen uses Relate](#️-how-lumen-uses-relate)
- [🤖 How the tutor works](#-how-the-tutor-works)
- [🗄️ Where your data lives](#️-where-your-data-lives)
- [🛠️ Development](#️-development)
- [🩺 Troubleshooting](#-troubleshooting)
- [🧱 What was built](#-what-was-built)

</details>

## 💡 The problem

Chatbots answer the question you asked. They don't know what you have misunderstood.

Say you are stuck on **gradient descent**. The real cause may be older: you believe a derivative is the *height* of a curve, not its *slope*. Explaining gradient descent again will not fix that.

Lumen stores what you know as a graph, so it can follow the links backwards from where you are stuck to where the trouble started. In the sample learner, that one mix-up sits underneath **13 other ideas**, in maths, physics, chemistry and AI.

## ✨ Features

<table>
<tr>
<td width="50%" valign="top">

### 🌌 Your knowledge as a night sky
Every idea is a star. Brightness is how well you understand it, lines are what rests on what. View it as rings, a live constellation or a ladder, across four subjects.

</td>
<td width="50%" valign="top">

### 🌘 Misconceptions cast shadows
A wrong belief is a thing of its own in the graph. It throws a violet shadow over everything built on that idea, and clears when you show you have fixed it.

</td>
</tr>
<tr>
<td valign="top">

### 🎛️ Instruments, not paragraphs
A function plotter, a gradient descent visualiser and a reaction kinetics lab sit inside the lesson. The tutor can drive them, and you can drag every slider yourself.

</td>
<td valign="top">

### ✏️ It draws for any topic
Graphs, geometry, circuits, particle worlds, fields, algorithm steps and small simulations, drawn live inside a reply.

</td>
</tr>
<tr>
<td valign="top">

### ✅ Checks that ask why
Quiz cards ask how sure you are and why. A separate assessor grades the answer and writes the result to the graph in one transaction.

</td>
<td valign="top">

### 📝 Notes that live on the map
Markdown notes with `[[links]]` and KaTeX, mirrored into Relate. The tutor can suggest edits; you accept or reject them.

</td>
</tr>
<tr>
<td valign="top">

### 📥 Bring the notes you already have
In the desktop app, choose an Obsidian vault or any folder of Markdown notes (**Settings → Your data**, <kbd>Ctrl</kbd>+<kbd>K</kbd>, or **Start from your notes** on a new map). Lumen shows what it would add before adding anything:

- Each note you tick is copied into Lumen's vault. Your folder is only read.
- A note given one of the four subjects becomes an idea on your map, and `[[links]]` between notes become ties. A note can also come in as a note only.
- New ideas start faint: having written about something is not the same as still knowing it. Explain one back to light it.
- Bringing the same folder in again adds only what is new. It does not update copies you already have.

No model is called to do this. Only Markdown files (`.md`, `.markdown`) are read, up to 2,000 notes of 512 KB each.

### 🌱 Start empty, or with a sample
Begin with a blank sky that grows as you ask, or explore a made-up learner with 63 ideas, some progress, past sessions and two open mix-ups.

</td>
<td valign="top">

### 🎨 Themes in three colours
Light and dark themes, or mix your own, under Settings. <kbd>Ctrl</kbd>+<kbd>1</kbd> <kbd>2</kbd> <kbd>3</kbd> for Map, Lesson and Notes, and <kbd>Ctrl</kbd>+<kbd>K</kbd> to find any idea or note.

</td>
</tr>
</table>

## 📸 A closer look

<table>
<tr>
<td width="50%"><img src="docs/media/map-night.jpg" alt="The map: 24 of 63 ideas lit"><p align="center"><b>The map</b>: what you know, and what is fading</p></td>
<td width="50%"><img src="docs/media/shadow.jpg" alt="A misconception on Derivative shading the ideas built on it"><p align="center"><b>The shadow</b>: one mix-up, 13 ideas</p></td>
</tr>
<tr>
<td><img src="docs/media/check.jpg" alt="A check card showing Derivative brightening from 32% to 45%"><p align="center"><b>The check</b>: get it right and the idea brightens</p></td>
<td><img src="docs/media/notes.jpg" alt="The Notes room with a Chain Rule note, backlinks and neighbourhood"><p align="center"><b>Notes</b>: backlinks and neighbourhood</p></td>
</tr>
</table>

**One idea, three more subjects.** The slope you learn in maths is velocity in physics, a reaction rate in chemistry and the downhill step in AI.

| Physics: velocity | Chemistry: reaction rate | AI: gradient descent |
|:---:|:---:|:---:|
| <img src="docs/media/plotter.jpg" alt="Function plotter with a tangent line"> | <img src="docs/media/kinetics.jpg" alt="Reaction kinetics with particles and curves"> | <img src="docs/media/descent.jpg" alt="Gradient descent stepping down a loss curve"> |

<details>
<summary><b>☀️ A light theme, and starting from empty</b></summary>
<br>

| The Daylight theme | A new map after one question |
|:---:|:---:|
| <img src="docs/media/map-day.jpg" alt="The map in the daylight theme"> | <img src="docs/media/empty.jpg" alt="A new map with three ideas"> |

</details>

## 🚀 Quick start

You need **Node.js 20+**. The desktop app also needs **Rust 1.88+** and the [Tauri 2 prerequisites](https://tauri.app/start/prerequisites/) for your system.

### Look around first (no Rust, no API key)

```bash
git clone https://github.com/CyberSarvesh/lumen.git
cd lumen
npm install
npm run dev
```

Open `http://localhost:1420`. This is the **browser preview**: the sample learner's map and notes from a snapshot, with a scripted demo tutor. **It does not run Relate** and calls no model, so it shows the look and feel only. To see Relate itself, run `npm run inspect` (needs the [`relate` CLI](https://relatedb.ai/docs/get-started/install)) or the desktop app below. The **Preview** button at the bottom left holds the preview's options.

### Run the real app

```bash
npm run tauri:dev
```

The first build compiles Rust and takes a few minutes. Then:

1. Choose **Explore with a sample** or **Start from scratch**, if asked.
2. Open **Settings** (<kbd>Ctrl</kbd>+<kbd>,</kbd>), pick a provider, and add its API key or point Lumen at a local model. Keys are kept in your system keychain, not in a file. **Load models** lists what the provider offers, so you can choose.

| Provider | Environment variable (instead of Settings) | Default model |
|---|---|---|
| Google AI Studio | `GEMINI_API_KEY` | `gemini-3.5-flash` |
| Anthropic | `ANTHROPIC_API_KEY` | `claude-sonnet-5-5` |
| DeepSeek | `DEEPSEEK_API_KEY` | `deepseek-chat` |
| OpenAI | `OPENAI_API_KEY` | choose one |
| OpenRouter | `OPENROUTER_API_KEY` | `openrouter/auto` |
| Vercel AI Gateway | `AI_GATEWAY_API_KEY` | choose one |
| OpenCode (pay as you go) | `OPENCODE_API_KEY` | choose one |
| Groq | `GROQ_API_KEY` | choose one |
| Mistral | `MISTRAL_API_KEY` | `mistral-large-latest` |
| xAI | `XAI_API_KEY` | choose one |
| Together | `TOGETHER_API_KEY` | choose one |
| Ollama (local) | no key | choose one |
| LM Studio (local) | no key | choose one |
| Custom (any OpenAI-compatible server) | `LUMEN_CUSTOM_API_KEY`, if it needs one | choose one |

Lumen is built and tested with Gemini. The other services share one OpenAI-style connection (Claude has its own) that has been tried against Gemini's compatible endpoint and a local Ollama model, not against each company's live API, so treat them as experimental. The model must support tool calls.

A local model needs a context of about 16k tokens. Ollama's default is smaller: start it with `OLLAMA_CONTEXT_LENGTH=16384`. On a computer without a capable GPU, expect minutes per reply.

`LUMEN_PROVIDER` picks the provider when you have more than one set up, and `LUMEN_MODEL` overrides the model.

> [!NOTE]
> Lumen has been built and run on **Windows**. The only installer target configured is the Windows one (NSIS). macOS and Linux have not been tested.

## ⏱️ A five-minute tour

In the desktop app, with the sample learner and a key set:

1. **See the shadow.** On the map, press **Show me** on the Derivative mix-up. Violet spreads over what rests on it.
2. **Clear it up.** Press **Clear it up**. The tutor reads your map, plots a curve and draws the tangent.
3. **Open the trace.** Click the quiet line above the tutor's reply ("… Cypher queries") to read the openCypher it ran against Relate.
4. **Answer the check.** Say how sure you are and why, then watch Derivative brighten.
5. **Cross subjects.** Ask: *"Where does the derivative show up in chemistry?"*
6. **Find a link you have not made.** On the map select **Chain Rule**. The panel lists ideas from other subjects that are close in meaning but not linked to it.
7. **Read the notes.** Open **Notes**, then **Derivative**, and follow a `[[link]]`.
8. **Start from nothing.** In Settings choose **Start over**, then **Start from scratch**, and ask about anything. This erases the map and keeps your notes.

A model writes the lessons, so wording and steps differ from run to run.

## 🕸️ How Lumen uses Relate

**Mode:** single file (embedded in the app as a Rust library)<br>
**Why this mode:** a learner's model is personal and should work with zero setup; see below<br>
**What the graph models:** concepts, the misconceptions about them, checks, mastery over time, lessons, instruments and notes; see [the graph model](#the-graph-model)<br>
**Where the data lives:** [`data/learner.rl`](data/learner.rl); see [where your data lives](#️-where-your-data-lives)

### Mode: embedded, single file

Relate runs **inside the app** as a Rust library (`relate = "=1.2.0"`). The whole learner graph is one `.rl` file. There is no server, no Docker and no connection string.

### Why this mode

| Need | What embedded Relate gives |
|---|---|
| A learner model that is personal | The graph stays in a file on your machine. |
| Zero setup | Clone and run. The graph opens with the app. |
| No half-recorded answers | Explicit transactions (`BEGIN` / `COMMIT` / `ROLLBACK`), retried on write conflicts, with the tutor and assessor sharing one database. |
| Something you can open and inspect | One file you can copy, rebuild from [`data/seed.cypher`](data/seed.cypher), or query with the `relate` CLI. |

### The graph model

```mermaid
erDiagram
    Concept ||--o{ Concept : "PREREQUISITE_OF, PART_OF"
    Concept ||--o{ Concept : "APPLIES_TO, RELATED_TO, CONTRASTS_WITH"
    Concept ||--o{ Misconception : "HAS_MISCONCEPTION"
    Session }o--o{ Concept : "COVERED"
    Check }o--|| Concept : "TESTED"
    Check }o--o| Misconception : "REVEALED"
    MasteryPoint }o--|| Concept : "OF"
    Component }o--o{ Concept : "TEACHES"
    Note }o--o| Concept : "ABOUT"
    Note }o--o{ Concept : "MENTIONS"
    Note }o--o{ Note : "LINKS_TO"
```

| Node | What it holds |
|---|---|
| `Concept` | name, subject, description, mastery, confidence, importance, review dates |
| `Misconception` | the wrong belief in words, when it appeared, whether it is resolved |
| `Check` | the question, your answer, whether it was right, how sure you were, your reasoning |
| `MasteryPoint` | one change in mastery: how much, when and why |
| `Session` | what a lesson covered, with a summary |
| `Component` | an instrument and the ideas it teaches |
| `Note` | a mirror of a Markdown file. The file stays the source of truth |
| `Learner` | whether this map began empty or from the sample |

**Why a graph and not a table?** The useful questions here are path questions: what does this rest on, what does this mistake hold back, where else does this idea appear. Each is a short openCypher pattern.

### The queries that matter

`npm run inspect` runs all of these (and a count by subject) on the committed store. The tables below are from the sample learner **after the app's first launch**, which adds the chemistry pack: 63 ideas and 13 in the shadow. On the committed file as it is, before chemistry is added, you will see 48 ideas (maths 18, physics 14, AI 16) and 10 in the shadow, with the same shape of results.

**What is each mix-up holding back?**

```cypher
MATCH (root:Concept)-[:HAS_MISCONCEPTION]->(m:Misconception {resolved: false})
OPTIONAL MATCH (root)-[:PREREQUISITE_OF*1..4]->(b:Concept)
RETURN root.name AS mixup_on, count(DISTINCT b) AS ideas_in_shadow
```

| mixup_on | ideas_in_shadow |
|---|---|
| Derivative | 13 |
| Learning Rate | 0 |

**Where else does this idea show up?**

```cypher
MATCH (d:Concept {name: 'Derivative'})-[:PREREQUISITE_OF|APPLIES_TO]->(n:Concept)
WHERE n.subject <> d.subject
RETURN n.subject AS subject, collect(DISTINCT n.name) AS ideas
ORDER BY subject
```

| subject | ideas |
|---|---|
| ai | Gradient Descent |
| chemistry | Reaction Rate |
| physics | Velocity |

**What should I shore up before gradient descent?**

```cypher
MATCH path = (c:Concept)-[:PREREQUISITE_OF*1..5]->(:Concept {id: 'gradient-descent'})
WHERE c.mastery < 0.6
RETURN c.name AS idea, c.subject AS subject, c.mastery AS mastery, min(length(path)) AS steps_away
ORDER BY steps_away DESC, mastery
```

| idea | subject | mastery | steps_away |
|---|---|---|---|
| Partial Derivative | maths | 0.30 | 2 |
| Tangent Line | maths | 0.45 | 2 |
| Gradient Vector | maths | 0.28 | 1 |
| Derivative | maths | 0.32 | 1 |
| Optimization | ai | 0.58 | 1 |

### See what the tutor asks the graph, live

In the desktop app, every reply from the tutor carries a quiet line above it, such as **"8 Cypher queries"**. Open it to see the exact openCypher statements Relate ran for that reply, with their parameters, the number of rows each returned and how long it took. Statements that change the graph are marked. Nothing is mocked: these are recorded from the real calls (`GraphStore::query_params` and the transaction helpers) and sent to the screen alongside each tool result. The model never sees them, and they are not added to its history.

<p align="center"><img src="docs/media/cypher.jpg" alt="The lesson's trace opened to show the openCypher the tutor ran: learning_path, blocking_misconceptions and find_bridges, with parameters, row counts and timings" width="80%"></p>

### Vector search: ideas close in meaning that your map does not link

Every idea in the sample carries an embedding, and Relate holds a vector index over them (`CREATE VECTOR INDEX concept_embeddings`, cosine). Select an idea on the map and the side panel lists **"Close in meaning, not linked yet"**: the nearest ideas from other subjects that your map has no direct link to, with dashed lines to them on the sky. The tutor has the same search as a tool, `find_similar_ideas`, and uses it to name a bridge your map is missing.

<p align="center"><img src="docs/media/similar.jpg" alt="Chain Rule selected on the map; the panel lists Acceleration, Velocity, Newton's Second Law and Local Minima as close in meaning but not yet linked" width="90%"></p>

The statement is one call plus one graph question, so the meaning and the structure answer together:

```cypher
MATCH (c:Concept {id: $id})
CALL db.index.vector.queryNodes('concept_embeddings', $pool, $q) YIELD node, score
WHERE node.id <> $id AND node.subject <> c.subject
WITH c, node, score ORDER BY score DESC LIMIT $k
OPTIONAL MATCH p = shortestPath((c)-[*..4]-(node))
RETURN node.id, node.name, node.subject, score, length(p) AS hops
```

`hops` is how many links already separate the two ideas on your map (empty if none within four), so a close-in-meaning idea that is two or more links away is a connection you have not made yet. For Chain Rule it returns Backpropagation (already linked) and then Acceleration, Velocity, Newton's Second Law and Local Minima, which are not.

How it works, and what it is not:

- The embeddings (Gemini `gemini-embedding-001`, 256 numbers each) were made once with `cargo run --manifest-path src-tauri/Cargo.toml --bin lumen-cli -- embed` and are committed as [`data/embeddings.json`](data/embeddings.json). **The app needs no key for this.** When it opens a store it gives any idea without an embedding its vector and creates the index.
- Relate's vector index is an exact scan, not an approximate one, which is plenty for a few hundred ideas.
- Scores sit in a narrow band (about 0.90 to 0.95), so the list is ordered by meaning and shown with hops, not by small score gaps.
- Ideas you add yourself have no embedding yet, so they do not appear in this search.
- The committed `data/learner.rl` gets its embeddings the first time the app opens it, so run the app once before querying `concept_embeddings` with the CLI.

### Run them yourself

Install the [`relate` CLI](https://relatedb.ai/docs/get-started/install), then:

```bash
npm run inspect
```

It copies the store to a temporary file first, so nothing of yours is touched and the app can stay open. Or query a copy by hand:

<details>
<summary><b>🔍 By hand with the Relate CLI</b></summary>
<br>

macOS and Linux:

```bash
cp data/learner.rl /tmp/look.rl
relate query -d /tmp/look.rl --markdown "MATCH (c:Concept) RETURN c.subject, count(*) ORDER BY c.subject"
```

Windows PowerShell:

```powershell
Copy-Item data/learner.rl $env:TEMP/look.rl
relate query -d $env:TEMP/look.rl --markdown "MATCH (c:Concept) RETURN c.subject, count(*) ORDER BY c.subject"
```

Checked with Relate CLI 1.5.0.

</details>

## 🤖 How the tutor works

```mermaid
flowchart LR
    L(["Learner"]) -- "asks" --> T["Tutor<br/>model with tools"]
    T -- "paths, mix-ups, bridges" --> R[("Relate<br/>learner.rl")]
    T -- "drives" --> I["Instruments<br/>and drawings"]
    T -- "sets" --> C["Check card"]
    I --> L
    C -- "answer, sureness, reason" --> A["Assessor"]
    A -- "one transaction:<br/>Check, Misconception, mastery" --> R
    R -- "map relights" --> L
```

The tutor is told to look at the graph before teaching and to say why it chose its starting point. Answers to check cards are graded by the assessor, not by the tutor.

<details>
<summary><b>🧰 The tutor's tools</b></summary>
<br>

| Group | Tools |
|---|---|
| Read the map | `get_subgraph` · `learning_path` · `find_bridges` · `find_similar_ideas` (vector search) · `blocking_misconceptions` · `suggest_next` |
| Change the map | `add_concept` · `add_edge` · `update_mastery` · `record_misconception` · `resolve_misconception` · `log_check` |
| Teach | `ask_check_question` · `open_component` · `close_component` · `arrange_layout`, plus each instrument's own actions |
| Notes | `vault_list` · `vault_read` · `vault_create_note` · `vault_suggest_edit` · `save_session_summary` |

Graph tools run openCypher against the embedded store. Errors from Relate go back to the model word for word, so it can correct itself.

</details>

<details>
<summary><b>🧩 Adding an instrument</b></summary>
<br>

Create a folder in [`components/`](components) with a `manifest.ts` (what it teaches, its state and actions) and a React component. The app finds it by itself, the tutor gains a tool for each action, and the graph gains a `Component` node that `TEACHES` its ideas.

</details>

## 🗄️ Where your data lives

| How you run it | Folder |
|---|---|
| Development (`npm run tauri:dev`) | this repository |
| Installed app, Windows | `%APPDATA%\ai.lumen.learninglab` |
| Installed app, macOS (untested) | `~/Library/Application Support/ai.lumen.learninglab` |
| Installed app, Linux (untested) | `~/.local/share/ai.lumen.learninglab` |
| Anywhere you like | set `LUMEN_HOME` |

| Inside it | What |
|---|---|
| `data/learner.rl` | the Relate store. `LUMEN_STORE` points somewhere else |
| `vault/` | your notes, one Markdown file per idea |
| `notebooks/` | session summaries |
| `sessions/` | logs of what the tutor, the assessor and you did |

The committed [`data/learner.rl`](data/learner.rl) is the starting sample for maths, physics and AI. Chemistry comes from [`data/packs/chemistry.cypher`](data/packs/chemistry.cypher) and is added when the app first opens the store, which makes **63 ideas with 94 links** between them.

**What leaves your machine:** your messages, and the parts of your graph and notes that a lesson needs, go to the model provider you chose.

## 🛠️ Development

```bash
npm test             # front-end tests (Vitest)
npm run test:rust    # Rust tests: graph tools, assessor, transactions
npm run build        # type-check and build the front end
npm run inspect      # query a copy of the Relate store with the relate CLI
npm run seed         # rebuild data/learner.rl from the seed and packs
cargo run --manifest-path src-tauri/Cargo.toml --bin lumen-cli -- embed   # re-embed the sample ideas (needs a Gemini key)
npm run tauri:build  # build the installer
```

> [!WARNING]
> `npm run seed` and `npm run reset` **replace** the store and your progress in it.

<details>
<summary><b>🗂️ Project layout</b></summary>
<br>

```text
components/            instruments: function plotter, gradient descent, reaction kinetics
data/                  learner.rl, seed.cypher, subject packs
src/                   React front end: map, lesson, notes, drawings
src-tauri/src/
├── graph/             everything that talks to Relate
├── agent/             tutor, assessor, providers, keychain
├── storage/           notes and lessons on disk
├── paths.rs           where data lives
└── lib.rs             commands the front end calls
```

</details>

## 🩺 Troubleshooting

<details>
<summary><b>Port 1420 is refused (<code>EACCES</code>)</b></summary>
<br>

Windows sometimes reserves a block of ports that includes 1420. Check with:

```powershell
netsh int ipv4 show excludedportrange protocol=tcp
```

For the browser preview, run `npm run dev -- --port 5173`. For the desktop app, create a file `port.json`:

```json
{ "build": { "devUrl": "http://localhost:5173", "beforeDevCommand": "npm run dev -- --port 5173" } }
```

then run `npm run tauri:dev -- --config port.json`.

</details>

<details>
<summary><b>The tutor says it has no key</b></summary>
<br>

Add one in Settings (<kbd>Ctrl</kbd>+<kbd>,</kbd>), or set the environment variable in the same terminal you start the app from.

</details>

<details>
<summary><b>"… sent an empty reply" after a quiz card</b></summary>
<br>

`gemini-3.5-flash` sometimes ends a turn with nothing after it has already written its lesson and set the check. Lumen now asks once more, and if the model still has nothing to add, it ends the turn quietly: the lesson and the card stay, and you answer the card as usual. The message appears only when the model said nothing at all, in which case ask again.

</details>

## 🧱 What was built

- **Relate layer** in Rust: single-file persistence, subject packs, parameterised openCypher tools, transactions with retry, and a mirror of the notes into the graph.
- **Tutor and assessor:** streaming tool calls for hosted and local providers, and grading that records the answer, any mix-up and the new mastery together.
- **Three instruments** found automatically from their manifests, and a drawing language for other topics.
- **Map, lessons and notes** in React, with two themes, a browser preview and a start-from-empty mode.

## License

[MIT](LICENSE)

<div align="center">
<br>
<sub>Built for the Relate by Neo4j Hackathon</sub>
</div>

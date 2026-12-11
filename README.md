# Lumen

**A tutor that remembers how your understanding is connected.**

Built for the **Relate by Neo4j Hackathon ("Context, connected")**.

Lumen is a cross-platform desktop learning lab (Tauri 2 + Rust + React + TypeScript) where an AI tutor teaches mathematics, physics, and AI/ML by **driving interactive simulations** while reading and updating a live **Knowledge Graph of the learner** stored in **Relate**.

---

## Use case

Most AI tutors treat every conversation like a blank slate. If you struggle with **Gradient Descent**, a generic chatbot re-explains gradient descent — even when the real root cause is an unresolved misconception about **Derivatives** (confusing the height $f(x_0)$ with the tangent slope $f'(x_0)$).

Lumen models the learner as a **connected property graph** in Relate so the tutor can:
- **Traverse prerequisites (`PREREQUISITE_OF`)**: find the exact unmastered foundations on the path to any target concept and light them up in the Graph view.
- **Bridge across subjects (`APPLIES_TO`, `RELATED_TO`)**: explain new AI concepts through mastered Physics or Maths concepts (e.g., Physics *Potential Energy* → AI *Loss Function*, Maths *Derivative* → AI *Gradient Descent*).
- **Track misconceptions as first-class nodes (`HAS_MISCONCEPTION`)**: compute every downstream concept blocked by an unresolved misconception, fix the root cause interactively, and resolve the node live.
- **Remember across sessions (`Session`, `Check`)**: reopen the app and pick up right where you left off, recalling open misconceptions from last time.

---

## How it uses Relate

- **Mode:** Single-file embedded store (`data/learner.rl`)
  *(Note: Relate's official single-file bundle extension is `.rl`, per `relatedb.ai/docs`.)*
- **Why this mode:**
  - **Zero server, zero setup:** Relate runs in-process inside the Tauri Rust backend as a native library (`relate` crate). Judges clone the repo and immediately have a populated learner graph with no Docker or external database.
  - **Portable & inspectable:** The entire learner model lives in one self-contained `.rl` file (combining WAL + snapshot) committed to the repo at [`data/learner.rl`](data/learner.rl) and reproducible from [`data/seed.cypher`](data/seed.cypher).
  - **In-process ACID transactions:** The **Tutor agent** and the **Assessor** share the embedded `Arc<Database>` and write via explicit Relate transactions (`BEGIN` / `COMMIT` / `ROLLBACK` with conflict retry). The Assessor grades each check answer in Rust and writes the `Misconception`, `Check` and mastery update in **one** transaction, so a failure never leaves a half-recorded answer.
- **What the graph models:**
  - **Nodes:** `Concept` (48 seeded across Maths, Physics, AI/ML), `Misconception` (first-class unresolved/resolved nodes), `Session`, `Check`, and `Component` (auto-registered from frontend manifests).
  - **Edges:** `PREREQUISITE_OF`, `PART_OF`, `RELATED_TO`, `APPLIES_TO`, `CONTRASTS_WITH`, `HAS_MISCONCEPTION`, `COVERED`, `TESTED`, `REVEALED`, `TEACHES`.

### Schema Diagram

```mermaid
graph LR
  C1["Concept<br/>(id, name, subject, mastery,<br/>confidence, importance,<br/>last_reviewed, next_review)"]
  C2["Concept"]
  M["Misconception<br/>(id, statement, first_seen, resolved)"]
  S["Session<br/>(id, started_at, ended_at, summary)"]
  K["Check<br/>(id, prompt, kind, answer_given, correct, at)"]
  P["Component<br/>(id, title)"]

  C1 -->|PREREQUISITE_OF / PART_OF| C2
  C1 -->|APPLIES_TO / RELATED_TO / CONTRASTS_WITH| C2
  C1 -->|HAS_MISCONCEPTION| M
  S -->|COVERED| C1
  K -->|TESTED| C1
  K -->|REVEALED| M
  P -->|TEACHES| C1
```

---

## Relate Graph Tools Exposed to the Agent

All graph tools execute parameterized openCypher directly against the embedded Relate store and return compact JSON (with verbatim Relate errors passed back for model self-correction):

| Tool | Purpose |
|---|---|
| `get_subgraph(concept_id, depth)` | Fetch concepts, misconceptions, and edges within 1–3 hops of a concept |
| `learning_path(target_id)` | Traverse `PREREQUISITE_OF*1..5` for unmastered prerequisites (`mastery < 0.6`) and light up the path in the UI |
| `find_bridges(target_id)` | Find mastered concepts (`mastery >= 0.7`) connected via `APPLIES_TO` / `RELATED_TO` for cross-subject analogies |
| `blocking_misconceptions(target_id?)` | Find unresolved misconceptions and all downstream concepts they block |
| `update_mastery(concept_id, delta, evidence)` | Transactional mastery & review-schedule update |
| `record_misconception(concept_id, statement)` | Create & link a new `Misconception` node (appears live in the Graph view) |
| `resolve_misconception(misconception_id, evidence)` | Mark a misconception resolved with evidence |
| `add_concept(...)` / `add_edge(from, type, to)` | Grow the learner's knowledge graph organically |
| `log_check(...)` | Record a `Check` node linked to the concept and any revealed misconception |
| `suggest_next()` | Rank next best concepts by open misconceptions, satisfied prerequisites, importance, and due dates |
| `save_session_summary(...)` | Persist a `Session` node in Relate and write a Markdown + KaTeX summary to `notebooks/` |

---

## Setup and run

### Prerequisites
- **Rust** 1.88+ (`rustc`, `cargo`)
- **Node.js** 20+ & `npm`
- **An API key** for the tutor: Google AI Studio (Gemini), DeepSeek, or Anthropic (Claude)
- Platform Tauri 2 prerequisites (WebView2 on Windows, Xcode CLT on macOS, WebKitGTK on Linux)

### 1. Install dependencies
```bash
npm install
```

### 2. Configure your API key (Google AI Studio, DeepSeek or Anthropic)
Lumen supports **Google AI Studio (Gemini)**, **DeepSeek** (experimental) and **Anthropic (Claude)** with full streaming tool calling. Gemini keys are free to make; DeepSeek is the cheapest for long sessions; Claude is the strongest and costs the most.

> **DeepSeek is experimental.** It passes Lumen's tests but has not yet been tried in a real lesson. If something goes wrong, switch back to Gemini in Settings and please open an issue.

Either export an environment variable in your shell:
```bash
# Google AI Studio (default: gemini-3.5-flash)
export GEMINI_API_KEY="AIza..."

# OR DeepSeek, experimental (default: deepseek-chat)
export DEEPSEEK_API_KEY="sk-..."

# OR Anthropic Claude (default: claude-sonnet-5-5)
export ANTHROPIC_API_KEY="sk-ant-..."

# Optional: pick the provider or model when more than one key is set
export LUMEN_PROVIDER=deepseek        # gemini | deepseek | anthropic
export LUMEN_DEEPSEEK_MODEL=deepseek-chat
```
Or simply launch Lumen and paste any of these keys in the first-run Settings modal — Lumen stores it securely in your OS keychain (`keyring` crate) and never writes it to plain files.

### 3. Run Lumen
```bash
npm run tauri:dev
```
The app opens with the seeded Relate graph ([`data/learner.rl`](data/learner.rl)) already loaded: **48 concepts**, **93+ relationships**, **3 past sessions**, and **2 unresolved misconceptions**.

### Useful commands
```bash
npm run seed         # Rebuild data/learner.rl from data/seed.cypher
npm run reset        # Restore data/learner.rl to the initial seeded state
npm run test:rust    # Run Rust unit tests for all Relate graph tools & concurrent transactions
npm run build        # Type-check and build the frontend bundle
```

---

## Starting out

A new copy asks how to begin. **Start from scratch** gives an empty map that the tutor grows as you learn: it adds the ideas you study, links them to what they rest on, and writes notes with `[[links]]`. **Explore with a sample** loads a made-up learner with 63 ideas, some progress and a few notes. *Start over* in Settings (Ctrl+,) brings the choice back; it erases the map but keeps your notes.

## Where the data lives

A development build (`npm run tauri:dev`) keeps everything in this repository. An installed copy keeps it in your app-data folder (`%APPDATA%\ai.lumen.learninglab` on Windows), and the starting map and notes are built into the app. Set `LUMEN_HOME=/some/folder` to use another folder in either case.

In this repository (`data/seed.cypher` and `components/` are source files and are not copied to app-data):

- [`data/learner.rl`](data/learner.rl) — Seeded single-file Relate database (overridable via `LUMEN_STORE=/path/to/custom.rl`)
- [`data/seed.cypher`](data/seed.cypher) — Readable openCypher script used to generate `data/learner.rl`
- [`notebooks/`](notebooks/) — Session summary pages in Markdown + KaTeX
- [`sessions/`](sessions/) — Per-session JSON logs of Tutor, Assessor, and learner actions
- [`components/`](components/) — Auto-discovered interactive lab components (`function_plotter`, `gradient_descent`) with manifests

---

## License

[MIT](LICENSE)

---

## What I built during the hackathon

1. **Embedded Relate Rust Graph Layer (`src-tauri/src/graph/`)**: Single-file `.rl` persistence, `LUMEN_STORE` override, reproducible `seed`/`reset` CLI, 12+ parameterized openCypher graph tools, and full Rust unit tests including concurrent transaction tests.
2. **Graph-First Agent Harness & Assessor (`src-tauri/src/agent/`)**: Streaming Claude Messages API tool loop, dynamic `<componentId>__<action>` tool generation from component manifests, OS keychain API key management, and a backend **Assessor** that grades check answers (strict matching, numeric tolerance, MCQ labels) and writes check/mastery/misconception updates atomically in a single Relate transaction.
3. **Auto-Discovered Interactive Components (`components/`)**:
   - **Function Plotter (Maths)**: 60fps Canvas curve plotting, draggable $x_0$, animated tangent line & rise/run triangle, height $f(x_0)$ vs. slope $f'(x_0)$ readout, tutor cursor badge.
   - **Gradient Descent Visualizer (AI/ML)**: 1D loss curve + tangent bridge & 2D contour surface, learning rate slider (convergence / oscillation / divergence), step-by-step and continuous play modes.
4. **Live Knowledge Graph View (`src/components/GraphView.tsx`)**: Force-directed Cytoscape.js visualization with mastery color gradient, importance sizing, due-for-review halo, first-class Misconception diamond nodes, Learning Path highlight mode, subject filters, live animated updates, and Node Inspector with "Teach me this".
5. **Scholarly Study-Room UI & Persistence**: Light/dark themes, Source Serif 4 + JetBrains Mono + KaTeX rendering, collapsible tool activity chips, interactive comprehension check cards, cross-session misconception recall on launch, and Markdown + KaTeX session notebooks.

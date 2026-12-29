# How Lumen uses Relate

[Back to the README](../README.md)

**Mode:** single file (embedded in the app as a Rust library)<br>
**Why this mode:** a learner's model is personal and should work with zero setup; see below<br>
**What the graph models:** concepts, the misconceptions about them, checks, mastery over time, lessons, instruments and notes; see [the graph model](#the-graph-model)<br>
**Where the data lives:** [`data/learner.rl`](../data/learner.rl); see [where your data lives](../README.md#️-where-your-data-lives)

### Mode: embedded, single file

Relate runs **inside the app** as a Rust library (`relate = "=1.2.0"`). The whole learner graph is one `.rl` file. There is no server, no Docker and no connection string.

### Why this mode

| Need | What embedded Relate gives |
|---|---|
| A learner model that is personal | The graph stays in a file on your machine. |
| Zero setup | Clone and run. The graph opens with the app. |
| No half-recorded answers | Explicit transactions (`BEGIN` / `COMMIT` / `ROLLBACK`), retried on write conflicts, with the tutor and assessor sharing one database. |
| Something you can open and inspect | One file you can copy, rebuild from [`data/seed.cypher`](../data/seed.cypher), or query with the `relate` CLI. |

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

`npm run inspect` runs all of these (and a count by subject) on the committed store. The tables below are from the sample learner **after the app's first launch**, which adds the chemistry, biology and AI packs: 100 ideas and 16 in the shadow. On the committed file as it is, before the packs are added, you will see 48 ideas (maths 18, physics 14, AI 16) and 10 in the shadow, with the same shape of results.

**What is each mix-up holding back?**

```cypher
MATCH (root:Concept)-[:HAS_MISCONCEPTION]->(m:Misconception {resolved: false})
OPTIONAL MATCH (root)-[:PREREQUISITE_OF*1..4]->(b:Concept)
RETURN root.name AS mixup_on, count(DISTINCT b) AS ideas_in_shadow
```

| mixup_on | ideas_in_shadow |
|---|---|
| Derivative | 16 |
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
| biology | Population Growth |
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

<p align="center"><img src="media/cypher.webp" alt="The lesson's trace opened to show the openCypher the tutor ran: learning_path, blocking_misconceptions and find_bridges, with parameters, row counts and timings" width="80%"></p>

### Vector search: ideas close in meaning that your map does not link

Every idea in the sample carries an embedding, and Relate holds a vector index over them (`CREATE VECTOR INDEX concept_embeddings`, cosine). Select an idea on the map and the side panel lists **"Close in meaning, not linked yet"**: the nearest ideas from other subjects that your map has no direct link to, with dashed lines to them on the sky. The tutor has the same search as a tool, `find_similar_ideas`, and uses it to name a bridge your map is missing.

<p align="center"><img src="media/similar.webp" alt="Chain Rule selected on the map; the panel lists Acceleration, Velocity, Newton's Second Law and Local Minima as close in meaning but not yet linked" width="100%"></p>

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

- The embeddings (Gemini `gemini-embedding-001`, 256 numbers each) were made once with `cargo run --manifest-path src-tauri/Cargo.toml --bin lumen-cli -- embed` and are committed as [`data/embeddings.json`](../data/embeddings.json). **The app needs no key for this.** When it opens a store it gives any idea without an embedding its vector and creates the index.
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

Create a folder in [`components/`](../components) with a `manifest.ts` (what it teaches, its state and actions) and a React component. The app finds it by itself, the tutor gains a tool for each action, and the graph gains a `Component` node that `TEACHES` its ideas.

</details>

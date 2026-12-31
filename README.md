<div align="center">

<img src="docs/media/banner.webp" alt="Lumen: see what you really understand" width="100%">

**An AI tutor that remembers how your understanding is connected.**<br>
It keeps a map of what you know, finds the idea that is really holding you back,<br>
teaches it with live instruments, and lights your map up as you learn.

[![License](https://img.shields.io/badge/license-MIT-d5c4a1?style=flat-square)](LICENSE)
[![Built on Relate](https://img.shields.io/badge/built%20on-Relate%20by%20Neo4j-018bff?style=flat-square&logo=neo4j&logoColor=white)](docs/relate.md)
[![Tauri 2](https://img.shields.io/badge/Tauri-2-24c8db?style=flat-square&logo=tauri&logoColor=white)](https://tauri.app)

### [▶ Try it in your browser](https://lumen.sarveshmohite.me) · [⬇ Download for Windows](https://github.com/CyberSarvesh/lumen/releases/latest)

Free. No account. The browser demo works on a phone too: its learner is made up and its tutor is scripted.

<a href="https://lumen.sarveshmohite.me"><img src="docs/media/film.webp" alt="A 16-second film of the app: the map changes colour, fills with stars from 0 to 24 lit ideas, then the physics, biology, chemistry, maths and AI instruments run" width="100%"></a>

[Build from source](#-quick-start) · [Use your own AI app](#-learn-with-the-ai-app-you-already-have) · [How it uses Relate](docs/relate.md) · [Does it work?](docs/grading.md) · [Privacy](PRIVACY.md) · [Contribute](CONTRIBUTING.md)

</div>

## 🧭 Your first five minutes

1. **[Download the installer](https://github.com/CyberSarvesh/lumen/releases/latest)** (the file ending in `-setup.exe`) and open it. It isn't signed yet, so Windows may say "Windows protected your PC": choose **More info**, then **Run anyway**.
2. Press **Light your first star** to begin with one question, or choose **Just look around** to see the sky of Maya, a made-up learner, at the idea she has wrong. This needs no key and no AI.
3. Press **Make my own**, then **Learn something**. **Find my starting sky** asks up to 8 quick questions and lights the ideas you already have, and a **ready-made lesson** takes five minutes. Neither needs a key.
4. To be taught anything you ask about, give Lumen an AI model: a free key from Google, or one that runs on your own computer. Settings shows you how.

Something confusing? [Tell us](https://github.com/CyberSarvesh/lumen/issues/new/choose). That is a bug too.

## 🌌 Your knowledge as a night sky

Every idea is a star. Brightness is how well you understand it. Lines show what rests on what, and fade where your knowledge stops. A soft halo marks what to learn next. It covers maths, physics, chemistry, biology and AI, from the maths of training to how a chatbot picks its next word.

<img src="docs/media/map.webp" alt="The map: 24 of 100 ideas lit, grouped by subject" width="100%">

**Watch it grow** plays your map lighting up in the order you learned it. **Share** turns it into a picture or a short video, made on your computer. Nothing is uploaded.

<img src="docs/media/grow.webp" alt="A 12-second replay of the sample map lighting up, idea by idea, from an empty sky to 24 of 100" width="100%">

Ideas also **fade**. One you leave alone dims a little each day, and recalling it brings it back. The longer it had been, the more slowly it fades next time.

## 🌘 See what is really holding you back

Chatbots answer the question you asked. They don't know what you have misunderstood.

Say you are stuck on **gradient descent**. The real cause may be older: you believe a derivative is the *height* of a curve, not its *slope*. Lumen stores that wrong belief as a thing of its own, and it casts a violet shadow over everything built on the idea. In the sample learner it sits underneath **16 other ideas**.

<img src="docs/media/shadow.webp" alt="Derivative selected: its mix-up shades the ideas built on it, with the side panel explaining why" width="100%">

When you clear one up, its shadow drains off the map, idea by idea.

## 📖 Lessons that need no AI

Eleven ready-made lessons across all five subjects, each about something people often get wrong: *After five heads, is tails due? Does a wave carry the water along? Can you train an AI for too long?* They ask first, answer what you said, and show you on an instrument. Your answers light your map like any others.

They work in the [online demo](https://lumen.sarveshmohite.me) too. Know a subject well? [Write one](docs/ready-made-lessons.md): it is one file of text and questions.

## ✅ Checks that ask why

Say how sure you are and why. A separate assessor grades the answer, and the idea brightens on your map.

<p align="center"><img src="docs/media/check.webp" alt="An answered check card: Derivative brightens from 32% to 45%" width="80%"></p>

**Does it get this right?** We test it on made-up answers and publish the results, including what it got wrong: [how well Lumen judges answers](docs/grading.md). It can still misjudge you, so every mix-up shows the words it came from, and **That's not what I think** takes it off.

## 🎛️ Instruments, not paragraphs

Lessons come with things you can play with, and you can drag every slider yourself. Eleven are built in, and the tutor can drive them: a function plotter, chance, motion, waves, reaction kinetics, a cell explorer, natural selection, gradient descent, a tiny neural network, attention and next word. They all work with the keyboard alone. Know something that would make a good one? [Build it](docs/build-an-instrument.md).

**Maths: slope and tangent**

<img src="docs/media/plotter.webp" alt="Function plotter with a tangent line at x = 2" width="100%">

**Physics: projectile motion**

Launch a ball, change its speed, angle, height and gravity, and watch the two parts of its velocity: the sideways one stays put while the vertical one runs down and turns round. Keep one shot on screen to compare it with the next.

<p align="center"><img src="docs/media/motion.webp" alt="A ball rising with its velocity arrows, a fainter second path for comparison, and graphs of height and vertical speed" width="70%"></p>

**Predict what happens**, under each one, asks for your guess before it runs. A guess is only for you: it is never graded, and never changes your map.

**And it can draw almost anything else.** Inside a reply or a note, the tutor can put any of 17 kinds of live drawing: graphs, geometry, simulations, circuits, fields, algorithms step by step, and these four. It only says *what* to draw. Lumen works out the numbers itself: the angles, slopes, forces and eigenvectors. **[Turn them and play with them in your browser](https://lumen.sarveshmohite.me/#draw)**, with no key.

| A molecule to turn | A 3D graph, with its slopes |
|:---:|:---:|
| <img src="docs/media/draw-molecule.webp" alt="Caffeine as balls and sticks, with its formula" width="100%"> | <img src="docs/media/draw-surface.webp" alt="A saddle surface in 3D, with a point on it, the slope each way and the gradient" width="100%"> |
| **What a matrix does to the plane** | **The forces on a block** |
| <img src="docs/media/draw-matrix.webp" alt="A grid moved by a matrix, with its eigenvectors as dashed lines" width="100%"> | <img src="docs/media/draw-forces.webp" alt="A block on a slope with its weight, friction and the push of the surface, and sliders" width="100%"> |

**Chemistry: reaction rate and equilibrium**

<img src="docs/media/kinetics.webp" alt="Reaction kinetics with particles and concentration curves" width="100%">

**Biology: the cell**

Click a part of an animal or plant cell to see what it does, light up what only one of them has, or be asked to find a part. It is a schematic, not to scale.

<p align="center"><img src="docs/media/cell.webp" alt="Plant cell with its chloroplasts highlighted and a note on what they do" width="70%"></p>

**AI: a network that learns too much**

A real neural network, trained while you watch. Here it has learned its 30 dots by heart, the wrongly coloured ones included, and does worse on dots it has never seen.

<img src="docs/media/network.webp" alt="Tiny Network: a winding line round every dot, none of its own 30 dots wrong, and 30% of 200 new ones wrong" width="100%">

| Maths: is tails due? | Biology: nobody changes, the population does |
|:---:|:---:|
| <img src="docs/media/chance.webp" alt="5,000 coin flips settling at half heads, with 84 heads and 85 tails right after five heads in a row" width="100%"> | <img src="docs/media/selection.webp" alt="Beetles on dark ground, most of them dark after 14 generations" width="100%"> |

## 🔗 Links you haven't made yet

Select an idea and Lumen lists ideas from other subjects that are close in meaning but not linked on your map.

<img src="docs/media/similar.webp" alt="Chain Rule selected, with dashed lines to ideas close in meaning in physics and AI" width="100%">

## 🔎 Look it up, when you say so

The tutor can check Wikipedia, arXiv or Europe PMC (short extracts, not whole papers, and not the wider web). It shows you the exact search first, and nothing is sent until you allow it. The pages it read are listed under the reply. While a reply holds text from outside, the tutor can't change your map, so a web page can't use it to add or erase anything there.

## 📝 Notes that live on the map

Markdown notes with `[[links]]` and KaTeX. The tutor can suggest edits; you accept or reject them.

<img src="docs/media/notes.webp" alt="The Chain Rule note with its backlinks and neighbourhood" width="100%">

**Start from a syllabus or a PDF.** In the desktop app, choose a course outline, a chapter or a paper (on a new map, in **Settings → Your data**, or <kbd>Ctrl</kbd>+<kbd>K</kbd>). Your model suggests up to 30 ideas and what each one rests on. You untick what you don't want, and only then is anything added. New ideas start dark. Scanned PDFs, which are pictures of pages, can't be read yet.

**Bring the notes you already have.** In the desktop app, choose an Obsidian vault or any folder of Markdown notes (**Settings → Your data**, <kbd>Ctrl</kbd>+<kbd>K</kbd>, or **Bring my own** on a new map). Lumen shows what it would add before adding anything:

- Each note you tick is copied into Lumen's vault. Your folder is only read.
- A note given one of the five subjects becomes an idea on your map, and `[[links]]` between notes become ties. A note can also come in as a note only.
- New ideas start faint: having written about something is not the same as still knowing it. Explain one back to light it.
- Bringing the same folder in again adds only what is new. It does not update copies you already have.

No model is called to do this. Only Markdown files (`.md`, `.markdown`) are read, up to 2,000 notes of 512 KB each.

## 📦 Map packs: share a map, start from someone else's

A map pack is a set of linked ideas in one small file. **Mechanics** and **Statistics** come with the app, and you can open any pack someone sends you. You look it over first, and every idea starts dark on your map. No API key is needed.

Made a good map of your own course? **Make a pack** saves the ideas you choose, never your scores, answers, mix-ups or notes. Send it to a friend or a class, or [share it with everyone](map-packs/README.md). No code needed.

Find both in the desktop app, under **Settings → Your data**.

## 🧩 Plugins: change what Lumen is

A plugin is one small file that adds a game, a tool or a whole new room to Lumen. **Constellations** comes with the app: it hides the links between a few ideas on your own map, and you draw them back in.

<img src="docs/media/plugin.webp" alt="The Constellations plugin: ideas from the learner's map as stars, with some of the lines between them drawn in" width="100%">

You see what a plugin can do before you add it. Each one runs in a sealed page of its own: it can't use the internet, read your notes or API keys, or light a star. Only a real answer does that.

Find them in the desktop app under **Settings → Plugins**. They work on Windows for now. Can you write a web page? Then [you can make one](plugins/README.md), with no Rust, no React and nothing to build.

## 👥 Study together: two skies on one map

Swap a small file with a friend and see both your maps as one sky. Each star is split: the left half is you, the right half is them.

<img src="docs/media/together.webp" alt="Two maps as one sky, with each star split between you and a friend, and a list of what each could teach the other" width="100%">

Lumen works out **what you could teach them, what they could teach you, and what to learn together**, starting with what each of you is ready for. You choose which ideas go in your file, and it shows how well you know each one before you save it. An idea a friend left out is shown as left out, never as something they don't know.

There is no account and no server. You pass the files yourselves, by message, email or USB stick, and comparing them works offline. Opening one changes nothing on your map. No API key is needed.

In the desktop app: press **Ctrl+K** and type *study together*, or go to **Settings → Your data**.

## 🔌 Learn with the AI app you already have

No API key? An AI app that supports local [MCP](https://modelcontextprotocol.io) servers can be the tutor. Ask it to teach you: it reads your map to find where to start, and your answers light the map up in Lumen as you give them. It is off until you turn it on. [How to connect one](#use-the-ai-app-you-already-have-no-api-key).

## 🎨 Ten themes, or your own three colours

| Dracula | Nord |
|:---:|:---:|
| <img src="docs/media/theme-dracula.webp" alt="The map in the Dracula theme" width="100%"> | <img src="docs/media/theme-nord.webp" alt="The map in the Nord theme" width="100%"> |
| **Daylight** | **Sage** |
| <img src="docs/media/theme-daylight.webp" alt="The map in the Daylight theme" width="100%"> | <img src="docs/media/theme-sage.webp" alt="The map in the Sage theme" width="100%"> |

<kbd>Ctrl</kbd>+<kbd>1</kbd> <kbd>2</kbd> <kbd>3</kbd> switches between Map, Lesson and Notes, and <kbd>Ctrl</kbd>+<kbd>K</kbd> finds any idea or note.

## 🚀 Quick start

You need **Node.js 20+**. The desktop app also needs **Rust 1.88+** and the [Tauri 2 prerequisites](https://tauri.app/start/prerequisites/) for your system.

### Look around first (no Rust, no API key)

```bash
git clone https://github.com/CyberSarvesh/lumen.git
cd lumen
npm install
npm run dev
```

Open `http://localhost:1420`. This is the **browser demo**, the same one that is [online](https://lumen.sarveshmohite.me): the sample learner's map and notes from a snapshot, with a scripted demo tutor. **It does not run Relate** and calls no model, so it shows the look and feel only. To see Relate itself ([how Lumen uses it](docs/relate.md)), run `npm run inspect` (needs the [`relate` CLI](https://relatedb.ai/docs/get-started/install)) or the desktop app below. The **Demo** button holds its options.

### Run the real app

```bash
npm run tauri:dev
```

The first build compiles Rust and takes a few minutes. Then:

1. Choose **Just look around** or **Learn something**, if asked.
2. Open **Settings** (<kbd>Ctrl</kbd>+<kbd>,</kbd>), pick a provider, and add its API key or point Lumen at a local model. Keys are kept in your system keychain, not in a file. **Load models** lists what the provider offers, so you can choose.

| Provider | Environment variable (instead of Settings) | Default model |
|---|---|---|
| Google AI Studio | `GEMINI_API_KEY` | `gemini-3.5-flash` |
| Anthropic | `ANTHROPIC_API_KEY` | `claude-sonnet-5-5` |
| DeepSeek | `DEEPSEEK_API_KEY` | `deepseek-flash` |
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

A local model needs a context of about 16k tokens. Ollama's default is smaller: raise the context length in its settings, or start it with `OLLAMA_CONTEXT_LENGTH=16384`. If Ollama or LM Studio is already running, Lumen finds it and offers to use it. On a computer without a capable GPU, expect minutes per reply.

`LUMEN_PROVIDER` picks the provider when you have more than one set up, and `LUMEN_MODEL` overrides the model.

### Use the AI app you already have (no API key)

You talk to the tutor in that app, and it reads your map, adds ideas and records your answers here, live. Your plan's own limits apply.

1. In Lumen, open **Settings**, **Your data**, and turn on **AI apps**.
2. Press **Copy setup** and paste it into the app's MCP settings. In Claude Desktop that is **Settings**, **Developer**, **Edit Config**. If the file already lists other servers, add only the `lumen` part to them.
3. Restart the app, keep Lumen open, and ask: *"Read my Lumen map and teach me the next thing."*

It is off until you turn it on. An app can't set a score: it has to send the question and your own answer, one idea can gain at most 30 points a day this way, and each answer is labelled with the app it came from. It can also open the instruments and work them while it explains. It can't see your notes unless you turn on **Let them read your notes**; then it can suggest changes, and you accept or reject each one. It has been tried with Claude Code; other apps are untested.

When running from source, build the helper once first: `cargo build --manifest-path src-tauri/Cargo.toml --bin lumen-cli`.

> [!NOTE]
> Lumen has been built and run on **Windows**. The only installer target configured is the Windows one (NSIS). macOS and Linux have not been tested. If you have one, you can help: run the **Mac and Linux** workflow in the Actions tab of your fork, try the app it makes, and [say what happened](https://github.com/CyberSarvesh/lumen/issues/new/choose).

## ⏱️ A five-minute tour

In the desktop app, choose **Just look around** (the sky of Maya, a made-up learner with 100 ideas and two open mix-ups) and add a key:

1. **See the shadow.** Her map opens at **Derivative**, with the mix-up and the ideas it holds back in violet.
2. **Clear it up.** Press **Teach me Derivative**. The tutor reads your map, plots a curve and draws the tangent.
3. **Answer a check.** Press **Quiz me**, say how sure you are and why, then watch Derivative brighten.
4. **Look behind the reply.** Open the line above the tutor's reply ("… Cypher queries") to read what it asked the graph.
5. **Cross subjects.** Ask: *"Where does the derivative show up in chemistry?"*
6. **Find a link you have not made.** Select **Chain Rule** on the map and scroll the side panel.

A model writes the lessons, so wording and steps differ from run to run.

## 🗄️ Where your data lives

| How you run it | Folder |
|---|---|
| Development (`npm run tauri:dev`) | this repository |
| Installed app, Windows | `%APPDATA%\ai.lumen.learninglab` |
| From the Microsoft Store | `Lumen` in your own folder, such as `C:\Users\you\Lumen`, so uninstalling leaves it alone |
| Installed app, macOS (untested) | `~/Library/Application Support/ai.lumen.learninglab` |
| Installed app, Linux (untested) | `~/.local/share/ai.lumen.learninglab` |
| Anywhere you like | set `LUMEN_HOME`. Keys stay in the system keychain: set `LUMEN_KEYCHAIN` to any word to keep a test copy's apart |

| Inside it | What |
|---|---|
| `data/learner.rl` | the Relate store. `LUMEN_STORE` points somewhere else |
| `vault/` | your notes, one Markdown file per idea |
| `notebooks/` | session summaries |
| `sessions/` | logs of what the tutor, the assessor and you did |

The committed [`data/learner.rl`](data/learner.rl) is the starting sample for maths, physics and AI. Chemistry, biology and most of AI (how chatbots write, how AI sees, using it well) come from [`data/packs`](data/packs) and are added when the app first opens the store, which makes **100 ideas with 168 links** between them.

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
npm run store:package  # build the Microsoft Store package (see store/)
```

> [!WARNING]
> `npm run seed` and `npm run reset` **replace** the store and your progress in it.

<details>
<summary><b>🗂️ Project layout</b></summary>
<br>

```text
components/            the eleven instruments, one folder each
data/                  learner.rl, seed.cypher, subject packs
map-packs/             maps people have shared, one file each
plugins/               plugins people have shared, one file each, and how to make one
store/                 the Microsoft Store package and its page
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

## License

[MIT](LICENSE). Contributors keep their copyright and agree to a short [contributor agreement](CLA.md).

<div align="center">
<br>
</div>

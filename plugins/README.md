# Plugins

A plugin adds something new to Lumen: a game, a tool, a whole room of its own. It is **one file** of ordinary HTML, CSS and JavaScript. You don't need Rust, React or a build step, and you don't need to change Lumen.

The plugins in this folder come with the app, under **Settings → Plugins → Add a plugin**. To use one from anywhere else, download the file and open it there. Plugins work in Lumen on Windows for now.

## Make one in five minutes

Save this as `star-count.plugin.html`:

```html
<!doctype html>
<html>
<head>
<script type="application/json" id="lumen-plugin">
{
  "lumen_plugin": 1,
  "id": "star-count",
  "name": "Star count",
  "by": "Your name",
  "about": "Counts the stars you have lit.",
  "room": { "name": "Count", "icon": "star" },
  "reacts_to": ["star-brighter"],
  "can": ["map"]
}
</script>
<style>
  body { display: grid; place-content: center; text-align: center; }
  h1 { font-size: 72px; margin: 0; color: var(--accent); }
</style>
</head>
<body>
  <h1 id="n"></h1>
  <p>ideas lit</p>
  <script>
    async function count() {
      const { ideas } = await lumen.map();
      document.getElementById("n").textContent = ideas.filter((i) => i.light >= 0.65).length;
    }
    count();
    lumen.on("map-changed", count);
    lumen.on("star-brighter", (idea) => lumen.say(`${idea.name} just got brighter.`));
  </script>
</body>
</html>
```

Then in Lumen: **Settings → Plugins → Add a plugin → Open a plugin file**. After a change, open the file again and press **Replace it**.

You can also try it in a browser with `npm run dev`, which uses sample data. That page is not the sealed desktop app, so check it in the app before you share it.

`constellations.plugin.html` in this folder is a full example. You can ask an AI to write a plugin for you too: give it this page.

## What it says about itself

The `lumen-plugin` script is read before anything runs, and the learner sees all of it.

| Name | What it is |
|---|---|
| `lumen_plugin` | Always `1` |
| `id` | 2 to 40 small letters, numbers and dashes. The file is named after it: `star-count.plugin.html` |
| `name`, `by`, `about` | Up to 40, 60 and 240 letters |
| `version` | If you like, such as `"1.0"` |
| `room` | A place in the left rail: a `name` of up to 10 letters, and an `icon`: `star`, `game`, `timer`, `music`, `brush`, `flask`, `book`, `globe`, `puzzle`, `leaf`, `trophy` or `calculator` |
| `commands` | Up to 10 things to add to Ctrl+K, each with an `id` and a `name`. Picking one opens your room, if you have one |
| `reacts_to` | What it hears about, from the list below |
| `can` | What it may ask for. For now: `map` |

It needs at least one of `room`, `commands` and `reacts_to`.

## What you can use

| Call | What it does |
|---|---|
| `await lumen.map()` | `{ ideas, links }`. An idea has `id`, `name`, `subject`, `light` (0 to 1) and `fading`. A link has `from`, `to` and `kind`: `rests-on`, `part-of`, `applies-to`, `related` or `contrasts`. Needs `"can": ["map"]` |
| `lumen.on(event, f)` | Runs `f` when something happens |
| `lumen.onCommand(id, f)` | Runs `f` when the learner picks your command |
| `await lumen.save(value)` | Keeps one value, up to 200 KB of anything JSON can hold. `localStorage` doesn't work in a plugin |
| `await lumen.load()` | The value you saved, or `null` |
| `await lumen.say(text)` | A short note in the corner, under your plugin's name. 160 letters at most. One that comes within 5 seconds of the last is left out |
| `lumen.colour(name)` | A colour of the theme on screen, for a canvas |
| `lumen.lightColour(light)` | The colour of a star that bright |

**Events you ask for in `reacts_to`**

| Event | What `f` gets |
|---|---|
| `star-brighter` | The idea: `id`, `name`, `subject`, `light`, and `was` |
| `star-fading` | The idea that is due for review |
| `lesson-started` | Nothing |

**Events you always get:** `room-opened`, `room-closed`, `theme-changed`, and `map-changed` if you can see the map.

**Colours**, as CSS variables that follow all of Lumen's themes: `--sky`, `--surface`, `--raised`, `--line`, `--text`, `--soft`, `--faint`, `--accent`, `--on-accent`, and `--light-0` to `--light-10` for stars. Buttons already look like Lumen's; add `class="main"` for the one that matters most. `<html data-mode>` is `night` or `day`.

## What a plugin can't do

It runs in a sealed page of its own. These are the lines no plugin crosses:

- **It can't light a star, or change the map or notes.** A game can be about your ideas, but only answering Lumen's own questions makes them brighter. Otherwise the map would mean nothing.
- **It can't read** notes, lessons, files, mix-ups or API keys.
- **It can't use the internet.** Put pictures and sounds in the file as `data:` addresses. The file can be up to 1.5 MB.
- **It can't stop you turning it off.** Pause or remove it in Settings. If a plugin ever gets in the way before you can reach Settings, open Lumen with `lumen.exe --no-plugins`.

Because of the box, a few habits from ordinary pages don't work. Lumen tells you about most of them when you open the file:

- One plain `<script>` or several, but no `src=` and no `type="module"`.
- `addEventListener`, not `onclick="..."`.
- No links to other pages, pop-ups, `alert` or workers.
- A script that never lets go, like an endless loop, is stopped after about 20 seconds. Pause and resume the plugin to start it again.
- While your room is closed, the browser slows your timers to about once a second. Count time with `Date.now()`, not by counting ticks.

If your plugin doesn't start, open the file in a browser and look at its console: a typing mistake in the script shows up there.

## Share it with everyone

1. [Open an issue](https://github.com/CyberSarvesh/lumen/issues/new) saying what it does, so two people don't make the same one.
2. Put your file in this folder in a pull request. On GitHub's website, the [new file page](https://github.com/CyberSarvesh/lumen/new/main/plugins) does it without installing anything.
3. Add a screenshot in a dark theme and a light one.

A person reads every plugin before it ships with Lumen, so keep the code readable: no minified scripts. Check that it works with the keyboard, with an empty map, and in a light theme. A test opens every file in this folder and names anything that doesn't fit.

Plugins shared here are published under the project's [MIT license](../LICENSE). You keep your copyright, and we ask you to agree to a short [contributor agreement](../CLA.md) first. Pictures and sounds in it must be yours, or free to use that way.

## This will grow

This is the first version. Lumen's own look, map layers, tutor styles and tools, and notes and the internet with your permission are planned. What is on this page will keep working: if it ever has to change, `lumen_plugin` goes up to `2`.

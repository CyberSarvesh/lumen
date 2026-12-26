// What a plugin finds in its box: `window.lumen`. This runs inside the sealed
// page, in the same script as the plugin and before it. docs: plugins/README.md
(() => {
  const host = window.parent;
  const send = (m) => host.postMessage({ lumen: 1, ...m }, "*");
  const waiting = new Map();
  const listeners = new Map();
  const commands = new Map();
  let count = 0;

  const ask = (what, value) =>
    new Promise((resolve, reject) => {
      const n = ++count;
      waiting.set(n, { resolve, reject });
      send({ ask: what, n, value });
    });
  const trouble = (e) => send({ ask: "trouble", value: String((e && e.message) || e).slice(0, 300) });
  const run = (f, data) => {
    try {
      const r = f(data);
      if (r && typeof r.catch === "function") r.catch(trouble);
    } catch (e) {
      trouble(e);
      console.error(e);
    }
  };

  const setTheme = (t) => {
    const root = document.documentElement;
    root.dataset.mode = t.mode;
    for (const [k, v] of Object.entries(t.colours)) root.style.setProperty(`--${k}`, v);
  };

  window.addEventListener("message", (e) => {
    const m = e.data;
    if (e.source !== host || !m || m.lumen !== 1) return;
    if (m.reply) {
      const w = waiting.get(m.reply);
      waiting.delete(m.reply);
      if (w) m.error ? w.reject(new Error(m.error)) : w.resolve(m.value);
    } else if (m.ping) {
      send({ ask: "pong" });
    } else if (m.command) {
      const f = commands.get(m.command);
      if (f) run(f);
    } else if (m.event) {
      if (m.event === "theme-changed") setTheme(m.data);
      for (const f of listeners.get(m.event) || []) run(f, m.data);
    }
  });
  window.addEventListener("error", (e) => trouble(e.message));
  window.addEventListener("unhandledrejection", (e) => trouble(e.reason));

  // Lumen's own keys still work while the learner is in a plugin's room.
  window.addEventListener(
    "keydown",
    (e) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey || !["k", "1", "2", "3", ","].includes(e.key.toLowerCase())) return;
      e.preventDefault();
      send({ ask: "key", value: e.key.toLowerCase() });
    },
    true
  );

  // Following a link would only leave an empty room: the box can't go anywhere.
  window.addEventListener(
    "click",
    (e) => {
      const a = e.target instanceof Element && e.target.closest("a[href]");
      if (!a || a.getAttribute("href").startsWith("#")) return;
      e.preventDefault();
      trouble("It has a link, and a plugin can't open links.");
    },
    true
  );

  const colour = (name) => getComputedStyle(document.documentElement).getPropertyValue(`--${name}`).trim();
  window.lumen = Object.freeze({
    /** Hear about something: a reaction, or room-opened, room-closed, map-changed, theme-changed. */
    on: (event, f) => void listeners.set(event, [...(listeners.get(event) || []), f]),
    /** Run when the learner picks one of the plugin's commands. */
    onCommand: (id, f) => void commands.set(id, f),
    /** The learner's ideas and links. Needs "map" in `can`. */
    map: () => ask("map"),
    /** Keep one value (anything JSON can hold), and read it back. */
    save: (value) => ask("save", JSON.stringify(value === undefined ? null : value)),
    load: async () => JSON.parse((await ask("load")) || "null"),
    /** A short note in the corner, signed with the plugin's name. */
    say: (text) => ask("say", String(text)),
    /** A colour of the current theme, for a canvas. */
    colour,
    /** The colour of a star this bright (0 to 1). */
    lightColour: (light) => colour(`light-${Math.round(Math.min(1, Math.max(0, light)) * 10)}`),
  });
  send({ ask: "ready" });
})();

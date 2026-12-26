// Plugins: one `.plugin.html` file each. This reads a file into its parts and
// says in plain words what is wrong with it. It decides nothing about safety:
// whatever comes out runs sealed in its own box (box.ts).

/** What a plugin may hear about, and what the add screen says about each. */
export const EVENTS = {
  "star-brighter": "Hears when an idea gets brighter, which one, and how bright it is",
  "star-fading": "Hears when an idea is due for review, and which one",
  "lesson-started": "Hears when a lesson starts, but nothing said in it",
} as const;
export type PluginEvent = keyof typeof EVENTS;

/** What a plugin may ask for. */
export const ABILITIES = {
  map: "Sees your ideas: their names, subjects, links and how brightly each is lit",
} as const;
export type Ability = keyof typeof ABILITIES;

/** Room icons come from this list: a plugin never puts its own markup in Lumen's window. */
export const ICONS = ["star", "game", "timer", "music", "brush", "flask", "book", "globe", "puzzle", "leaf", "trophy", "calculator"] as const;
export type PluginIcon = (typeof ICONS)[number];

export interface PluginCommand {
  id: string;
  name: string;
}

export interface Plugin {
  id: string;
  name: string;
  by: string;
  about: string;
  version: string;
  room: { name: string; icon: PluginIcon } | null;
  commands: PluginCommand[];
  reactsTo: PluginEvent[];
  can: Ability[];
  style: string;
  markup: string;
  script: string;
}

export type ReadPlugin = { ok: true; plugin: Plugin } | { ok: false; problems: string[] };

/** Big enough for a few pictures inside the file. Must match `storage/plugins.rs`. */
export const MAX_FILE = 1_500_000;
/** Names Windows keeps for itself. Must match `storage/plugins.rs`. */
const RESERVED = /^(con|prn|aux|nul|com\d|lpt\d)$/;
export const validId = (id: string) => /^[a-z0-9][a-z0-9-]{1,39}$/.test(id) && !RESERVED.test(id);

/** Text on one line, without the marks that hide letters or turn them around. */
export const oneLine = (text: string) =>
  text
    .replace(/[\u061C\u200B\u200E\u200F\u202A-\u202E\u2060-\u2069\uFEFF]/g, "")
    .replace(/[\p{Cc}\s]+/gu, " ")
    .trim();

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

/** A page's scripts, styles and the rest, without running or building any of it. */
function parts(text: string) {
  const scripts: { attrs: string; body: string }[] = [];
  const styles: string[] = [];
  const markup = text
    .replace(/<!--[\s\S]*?-->|<(script|style)\b([^>]*)>([\s\S]*?)<\/\1\s*>/gi, (_, tag?: string, attrs = "", body = "") => {
      if (tag?.toLowerCase() === "script") scripts.push({ attrs, body });
      else if (tag) styles.push(body);
      return "";
    })
    .replace(/<!doctype[^>]*>|<title\b[^>]*>[\s\S]*?<\/title\s*>|<\/?(?:html|head|body|meta)\b[^>]*>/gi, "")
    .trim();
  return { scripts, styles, markup };
}

export function readPlugin(raw: string): ReadPlugin {
  if (raw.length > MAX_FILE) return { ok: false, problems: ["This file is too big. A plugin can be up to 1.5 MB."] };
  // The browser reads every line ending as \n, and the box is sealed to the exact text.
  const text = raw.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n").replace(/\0/g, "");
  const { scripts, styles, markup } = parts(text);
  const label = scripts.filter((s) => /\bid\s*=\s*["']?lumen-plugin\b/i.test(s.attrs));
  if (label.length !== 1) {
    return { ok: false, problems: ['This isn\'t a Lumen plugin. A plugin has one <script type="application/json" id="lumen-plugin"> that says what it is.'] };
  }
  let m: unknown;
  try {
    m = JSON.parse(label[0].body);
  } catch (e) {
    return { ok: false, problems: [`The part that says what the plugin is can't be read: ${e instanceof Error ? e.message : e}`] };
  }
  if (!isObj(m)) return { ok: false, problems: ["The part that says what the plugin is should be a JSON object."] };
  if (m.lumen_plugin !== 1) {
    return {
      ok: false,
      problems: [typeof m.lumen_plugin === "number" ? "This plugin was made for a newer Lumen." : '"lumen_plugin" should be 1.'],
    };
  }

  const problems: string[] = [];
  const say = (p: string) => void problems.push(p);
  /** One line of plain text, never more than `max` letters. */
  const line = (v: unknown, name: string, max: number, needed = true): string => {
    const s = typeof v === "string" ? oneLine(v) : "";
    if (!s && (needed || v !== undefined)) say(`"${name}" is missing.`);
    if (s.length > max) say(`"${name}" is too long: ${max} letters at most.`);
    return s;
  };
  const list = (v: unknown, name: string): unknown[] => {
    if (v === undefined) return [];
    if (Array.isArray(v)) return v;
    say(`"${name}" should be a list.`);
    return [];
  };
  const known = <T extends string>(v: unknown, name: string, from: Record<T, string>): T[] =>
    list(v, name).filter((x): x is T => {
      const ok = typeof x === "string" && Object.hasOwn(from, x);
      if (!ok) say(`"${name}" has ${JSON.stringify(x)}, which Lumen doesn't know. It can be: ${Object.keys(from).join(", ")}.`);
      return ok;
    });

  const id = typeof m.id === "string" ? m.id : "";
  if (!validId(id)) say('"id" should be 2 to 40 small letters, numbers and dashes, like "star-timer".');

  let room: Plugin["room"] = null;
  if (m.room !== undefined) {
    const r = isObj(m.room) ? m.room : {};
    const icon = r.icon === undefined ? "puzzle" : r.icon;
    if (!ICONS.includes(icon as PluginIcon)) say(`The room's icon can be: ${ICONS.join(", ")}.`);
    room = { name: line(r.name, "room.name", 10), icon: icon as PluginIcon };
  }

  const commands = list(m.commands, "commands").map((c, i) => {
    const o = isObj(c) ? c : {};
    const cid = typeof o.id === "string" ? o.id : "";
    if (!validId(cid)) say(`Command ${i + 1} needs an "id" of small letters, numbers and dashes.`);
    return { id: cid, name: line(o.name, `commands[${i}].name`, 50) };
  });
  if (commands.length > 10) say("A plugin can have 10 commands at most.");
  if (new Set(commands.map((c) => c.id)).size < commands.length) say("Two commands have the same id.");

  const plugin: Plugin = {
    id,
    name: line(m.name, "name", 40),
    by: line(m.by, "by", 60),
    about: line(m.about, "about", 240),
    version: line(m.version, "version", 20, false),
    room,
    commands,
    reactsTo: [...new Set(known(m.reacts_to, "reacts_to", EVENTS))],
    can: [...new Set(known(m.can, "can", ABILITIES))],
    style: styles.join("\n"),
    markup,
    script: "",
  };
  if (!room && !commands.length && !plugin.reactsTo.length) say("It has no room, commands or reactions, so it would never do anything.");

  // Things the box refuses. Saying so here beats a plugin that opens blank.
  const code = scripts.filter((s) => s !== label[0]);
  if (code.some((s) => /\bsrc\s*=/i.test(s.attrs))) say("A script is loaded from another file. Put the code in this file: a plugin can't load anything.");
  if (code.some((s) => /\btype\s*=\s*["']?module/i.test(s.attrs))) say('A script has type="module". Use a plain <script>.');
  if (code.some((s) => s.body.includes("<!--"))) say('The script contains "<!--", which breaks a page inside a page. Write it as "<" + "!--".');
  if (/<script\b/i.test(markup)) say("A <script> is never closed.");
  if (/<style\b/i.test(markup)) say("A <style> is never closed.");
  if (/<[a-z][^>]*\son[a-z]+\s*=/i.test(markup)) say("The page uses onclick= or something like it. Use addEventListener in the script instead.");
  if (/<link\b/i.test(markup) || /@import\b/i.test(plugin.style)) say("A style is loaded from another file. Put it in a <style> in this file.");
  if (/<[a-z][^>]*\ssrc\s*=\s*["']?(?!data:|["'\s]|blob:)/i.test(markup)) say("A picture or sound is loaded from somewhere else. Put it in the file as a data: address.");
  plugin.script = code.map((s) => s.body).join("\n;\n");
  if (!plugin.script.trim()) say("It has no script, so it can't do anything.");

  return problems.length ? { ok: false, problems } : { ok: true, plugin };
}

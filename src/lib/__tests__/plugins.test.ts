import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { boxScript, buildBox, SANDBOX } from "../plugins/box";
import { ABILITIES, EVENTS, ICONS, readPlugin, validId, type Plugin } from "../plugins/file";
import { limiter, mapFor, newsBetween, plain, readAsk } from "../plugins/host";
import type { ConceptNode, FullGraphResponse } from "../../types/lumen";
import guide from "../../../plugins/README.md?raw";
import indexHtml from "../../../index.html?raw";
import tauriConf from "../../../src-tauri/tauri.conf.json?raw";

const LABEL = { lumen_plugin: 1, id: "star-timer", name: "Star timer", by: "Asha", about: "Times you.", room: { name: "Timer", icon: "timer" } };
const file = (label: object = {}, rest = "<style>p{color:red}</style><p>Hi</p><script>lumen.say('hi')</script>") =>
  `<!doctype html><html><head><title>x</title><script type="application/json" id="lumen-plugin">${JSON.stringify({ ...LABEL, ...label })}</script></head><body>${rest}</body></html>`;
const read = (text: string): Plugin => {
  const r = readPlugin(text);
  if (!r.ok) throw new Error(r.problems.join(" "));
  return r.plugin;
};
const problems = (text: string) => {
  const r = readPlugin(text);
  return r.ok ? "" : r.problems.join(" ");
};
const THEME = { mode: "night" as const, colours: { sky: "#000", text: "red;}</style><script>" } };

describe("reading a plugin file", () => {
  it("takes the page apart", () => {
    const p = read(file({ commands: [{ id: "go", name: "Go" }], reacts_to: ["star-brighter"], can: ["map"] }));
    expect(p).toMatchObject({ id: "star-timer", name: "Star timer", by: "Asha", room: { name: "Timer", icon: "timer" }, can: ["map"] });
    expect(p.style).toBe("p{color:red}");
    expect(p.markup).toBe("<p>Hi</p>");
    expect(p.script).toBe("lumen.say('hi')");
  });

  it("says what is wrong in one go", () => {
    expect(problems("<p>hello</p>")).toMatch("isn't a Lumen plugin");
    expect(problems(file({ lumen_plugin: 2 }))).toMatch("newer Lumen");
    const all = problems(file({ id: "Bad Id", name: "", can: ["keys"], reacts_to: ["typing"], room: { name: "Far too long a name", icon: "<svg>" } }));
    for (const said of ['"id"', '"name" is missing', '"keys"', '"typing"', "too long", "icon can be"]) expect(all).toMatch(said);
    expect(problems(file({ room: undefined }))).toMatch("never do anything");
  });

  it("names what the box would refuse, instead of opening blank", () => {
    const body = (b: string) => problems(file({}, b));
    expect(body('<script src="a.js"></script>')).toMatch("another file");
    expect(body('<script type="module">1</script>')).toMatch("module");
    expect(body('<button onclick="x()">x</button><script>1</script>')).toMatch("addEventListener");
    expect(body('<img src="https://a.b/c.png"><script>1</script>')).toMatch("data: address");
    expect(body('<link rel=stylesheet href=x><script>1</script>')).toMatch("<style>");
    expect(body("<script>let a = 1")).toMatch("never closed");
    expect(body('<script>x = "<!--"</script>')).toMatch("<!--");
    expect(body("<p>no code</p>")).toMatch("no script");
    expect(body('<img src="data:image/png;base64,AA"><script>1</script>')).toBe("");
  });

  it("shows a name as it is, with nothing hidden or turned around in it", () => {
    expect(read(file({ name: "Safe\u202E gnp.\u200Bexe", by: "a\n\tb" }))).toMatchObject({ name: "Safe gnp.exe", by: "a b" });
    expect(read(file({ name: "\u0915\u094D\u200D\u0937" })).name).toBe("\u0915\u094D\u200D\u0937");
  });

  it("only takes ids that are safe file names", () => {
    expect(["star-timer", "a1"].every(validId)).toBe(true);
    for (const bad of ["", "a", "-a", "../up", "A", "con", "nul", "com1", "a.b", "a/b", "a".repeat(41)]) expect(validId(bad), bad).toBe(false);
  });
});

describe("the plugins that come with Lumen", () => {
  const files = import.meta.glob<string>("../../../plugins/*.plugin.html", { query: "?raw", import: "default", eager: true });
  it.each(Object.entries(files))("%s can be added", (path, text) => {
    expect(problems(text)).toBe("");
    expect(path.split("/").pop(), "a plugin's file is named after its id").toBe(`${read(text).id}.plugin.html`);
  });
  it("the one in the guide works as it is", () => {
    const example = guide.replace(/\r\n/g, "\n").match(/```html\n([\s\S]*?)```/)![1];
    expect(problems(example)).toBe("");
  });
  it("the guide lists every event, ability and icon", () => {
    for (const word of [...Object.keys(EVENTS), ...Object.keys(ABILITIES), ...ICONS]) expect(guide).toContain(`\`${word}\``);
  });
  it("has at least one", () => expect(Object.keys(files).length).toBeGreaterThan(0));
});

describe("the sealed box", () => {
  it("runs one script, named by its hash, with WebRTC gone first", async () => {
    const plugin = read(file());
    const box = await buildBox(plugin, THEME);
    const script = boxScript(plugin);
    expect(box.match(/<script/g)).toHaveLength(1);
    expect(box).toContain(`<script>${script}</script>`);
    expect(box).toContain(`script-src 'sha256-${createHash("sha256").update(script).digest("base64")}'`);
    expect(script.startsWith("delete window.RTCPeerConnection;")).toBe(true);
    expect(script.indexOf("window.lumen =")).toBeLessThan(script.indexOf("lumen.say('hi')"));
  });

  it("gives a file with Windows line endings the same box", async () => {
    const text = file({}, "<p>a\nb</p>\n<script>\nlumen.say('hi')\n</script>");
    const crlf = await buildBox(read(text.replace(/\n/g, "\r\n")), THEME);
    expect(crlf).toBe(await buildBox(read(text), THEME));
    expect(crlf).not.toContain("\r");
  });

  it("lets nothing load, and puts its policy before anything else", async () => {
    const box = await buildBox(read(file()), THEME);
    expect(box.indexOf("Content-Security-Policy")).toBeLessThan(box.indexOf("<style"));
    expect(box).toContain("default-src 'none'");
    expect(box).not.toMatch(/https?:|unsafe-eval|connect-src|script-src 'unsafe/);
  });

  it("keeps the guards outside the box in place", () => {
    expect(SANDBOX).toBe("allow-scripts");
    expect(indexHtml).toContain(`<meta http-equiv="Content-Security-Policy" content="frame-src 'none'" />`);
    const args = JSON.parse(tauriConf).app.windows[0].additionalBrowserArgs as string;
    expect(args).toContain("IsolateSandboxedIframes:grouping/per-document");
    expect(args).toContain('--host-resolver-rules="MAP * ~NOTFOUND, EXCLUDE localhost, EXCLUDE *.localhost"');
  });
});

const concept = (id: string, mastery: number, due = false) =>
  ({ id, name: id.toUpperCase(), subject: "maths", mastery, due_for_review: due, description: "secret", last_reviewed: "x" }) as unknown as ConceptNode;
const graphOf = (concepts: ConceptNode[], edges: [string, string, string][] = []) =>
  ({ concepts, edges: edges.map(([source, target, edge_type]) => ({ id: "", source, target, edge_type })), misconceptions: [], sessions: [], store_path: "p" }) as FullGraphResponse;

describe("what a plugin and Lumen say to each other", () => {
  it("only takes messages it knows", () => {
    expect(readAsk({ lumen: 1, ask: "save", n: 3, value: "1" })).toEqual({ ask: "save", n: 3, value: "1" });
    expect(readAsk({ lumen: 1, ask: "ready" })).toEqual({ ask: "ready", n: 0, value: "" });
    for (const bad of [null, "ready", { ask: "ready" }, { lumen: 1, ask: "light_star" }, { lumen: 1, ask: "say", value: { a: 1 } }]) expect(readAsk(bad)).toBeNull();
  });

  it("gives the map without anything private", () => {
    const m = mapFor(graphOf([concept("slope", 0.614), concept("derivative", 0.2, true)], [["slope", "derivative", "PREREQUISITE_OF"], ["slope", "gone", "RELATED_TO"], ["slope", "x", "HAS_MISCONCEPTION"]]));
    expect(m.ideas[0]).toEqual({ id: "slope", name: "SLOPE", subject: "maths", light: 0.61, fading: false });
    expect(m.links).toEqual([{ from: "derivative", to: "slope", kind: "rests-on" }]);
    expect(JSON.stringify(m)).not.toMatch(/secret|last_reviewed|store_path/);
  });

  it("tells what got brighter or began to fade, and nothing about new ideas", () => {
    const before = graphOf([concept("a", 0.2), concept("b", 0.5), concept("c", 0.5)]);
    const after = graphOf([concept("a", 0.4), concept("b", 0.5, true), concept("c", 0.45), concept("new", 0.9, true)]);
    expect(newsBetween(before, after).map((n) => [n.event, n.data?.id])).toEqual([["star-brighter", "a"], ["star-fading", "b"]]);
    expect(newsBetween(before, after)[0].data).toMatchObject({ light: 0.4, was: 0.2 });
  });

  it("holds back a plugin that asks too often", () => {
    const ok = limiter(2, 1000);
    expect([ok(0), ok(10), ok(20), ok(1015)]).toEqual([true, true, false, true]);
  });

  it("shows a plugin's words as one plain line", () => {
    expect(plain("a\n\u202Eb\u200B  c", 20)).toBe("a b c");
    expect(plain("x".repeat(30), 10)).toBe(`${"x".repeat(9)}…`);
  });
});

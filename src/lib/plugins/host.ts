// Lumen's side of the box: what a plugin's messages may be, and what it is
// told. Everything a plugin sends is checked here first and only ever shown as
// plain text.
import type { FullGraphResponse } from "../../types/lumen";
import { masteryColor } from "../light";
import type { PluginTheme } from "./box";
import type { PluginEvent } from "./file";

const ASKS = ["ready", "map", "save", "load", "say", "key", "trouble"] as const;
export interface Ask {
  ask: (typeof ASKS)[number];
  n: number;
  value: string;
}

/** The largest value a plugin may save. Must match `storage/plugins.rs`. */
export const MAX_SAVE = 200_000;

/** A message from the box, or null if it isn't one we know. */
export function readAsk(data: unknown): Ask | null {
  if (typeof data !== "object" || data === null) return null;
  const { lumen, ask, n, value } = data as Record<string, unknown>;
  if (lumen !== 1 || !ASKS.includes(ask as Ask["ask"])) return null;
  if (value !== undefined && typeof value !== "string") return null;
  return { ask: ask as Ask["ask"], n: Number.isSafeInteger(n) ? (n as number) : 0, value: (value as string | undefined) ?? "" };
}

/** Plain text on one line: no hidden characters that could reorder what is around it. */
export const plain = (text: string, max: number) => {
  const s = text.replace(/[\p{Cc}\p{Cf}\s]+/gu, " ").trim();
  return s.length > max ? `${s.slice(0, max - 1).trimEnd()}…` : s;
};

/** At most `max` in any `ms`. What goes over is dropped, not queued. */
export function limiter(max: number, ms: number) {
  let times: number[] = [];
  return (now = Date.now()) => {
    times = times.filter((t) => now - t < ms);
    if (times.length >= max) return false;
    times.push(now);
    return true;
  };
}

const round = (light: number) => Math.round(light * 100) / 100;

export interface PluginMap {
  ideas: { id: string; name: string; subject: string; light: number; fading: boolean }[];
  links: { from: string; to: string; kind: "rests-on" | "part-of" | "applies-to" | "related" | "contrasts" }[];
}

const KINDS: Record<string, PluginMap["links"][number]["kind"]> = {
  PREREQUISITE_OF: "rests-on",
  PART_OF: "part-of",
  APPLIES_TO: "applies-to",
  RELATED_TO: "related",
  CONTRASTS_WITH: "contrasts",
};

/** What a plugin allowed to see the map gets: no descriptions, answers, mix-ups or dates. */
export function mapFor(graph: FullGraphResponse | null): PluginMap {
  const ideas = (graph?.concepts ?? []).map((c) => ({
    id: c.id,
    name: c.name,
    subject: c.subject,
    light: round(c.mastery),
    fading: c.due_for_review,
  }));
  const here = new Set(ideas.map((i) => i.id));
  const links = (graph?.edges ?? []).flatMap((e) => {
    const kind = KINDS[e.edge_type];
    if (!kind || !here.has(e.source) || !here.has(e.target)) return [];
    // "Slope comes before Derivative" is kept the way a pack says it: Derivative rests on Slope.
    return [kind === "rests-on" ? { from: e.target, to: e.source, kind } : { from: e.source, to: e.target, kind }];
  });
  return { ideas, links };
}

const COLOURS: Record<string, string> = {
  sky: "--bg",
  surface: "--surface",
  raised: "--surface-raised",
  line: "--line-strong",
  text: "--text",
  soft: "--text-soft",
  faint: "--text-faint",
  accent: "--accent",
  "on-accent": "--accent-ink",
};

/** The theme on screen now, in the few names a plugin can count on. */
export function themeNow(): PluginTheme {
  const root = document.documentElement;
  const css = getComputedStyle(root);
  const colours = Object.fromEntries(Object.entries(COLOURS).map(([name, from]) => [name, css.getPropertyValue(from).trim()]));
  for (let i = 0; i <= 10; i++) colours[`light-${i}`] = masteryColor(i / 10);
  return { mode: root.dataset.theme === "day" ? "day" : "night", colours };
}

export interface News {
  event: PluginEvent;
  data: { id: string; name: string; subject: string; light?: number; was?: number } | null;
}

/** What happened on the map between two looks at it. Ideas that weren't there before are not news. */
export function newsBetween(before: FullGraphResponse, after: FullGraphResponse): News[] {
  const old = new Map(before.concepts.map((c) => [c.id, c]));
  return after.concepts.flatMap((c) => {
    const o = old.get(c.id);
    if (!o) return [];
    const idea = { id: c.id, name: c.name, subject: c.subject };
    const out: News[] = [];
    if (c.mastery > o.mastery + 0.005) out.push({ event: "star-brighter", data: { ...idea, light: round(c.mastery), was: round(o.mastery) } });
    if (c.due_for_review && !o.due_for_review) out.push({ event: "star-fading", data: idea });
    return out;
  });
}

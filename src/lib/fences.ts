// Fenced blocks (```lang … ```) in notes and replies: which are drawings,
// which are instruments, which are code, and which drawings can't be read.

import { drawingEnd, readLoose } from "./looseJson";
import { normalize, VISUAL_TYPES } from "./visual";

export interface Fence {
  kind: "fence";
  lang: string;
  body: string;
  closed: boolean;
}
export type Segment = { kind: "text"; text: string } | Fence;

const VISUAL_LANGS = new Set(["visual", "plot", "chart", "diagram", "graph", "animation", "simulate", "world"]);
const INSTRUMENT_LANGS = new Set(["instrument", "simulation", "sim"]);
// Fences whose JSON is drawn only if it really is a drawing; otherwise shown as code.
const MAYBE_VISUAL_LANGS = new Set(["", "json", "json5", "js", "javascript"]);
const isVisualLang = (lang: string) => VISUAL_LANGS.has(lang) || (VISUAL_TYPES.has(lang) && !INSTRUMENT_LANGS.has(lang));

/**
 * Split out fenced blocks. A fence still open at the end (a reply mid-stream,
 * a note mid-edit) is returned with closed: false.
 */
export function splitFences(content: string): Segment[] {
  const out: Segment[] = [];
  // The closing ``` is on a line of its own, or right after a drawing's last }.
  const re = /^[ \t]*```[ \t]*([\w-]*)[^\n]*\n([\s\S]*?)(?:^[ \t]*|(?<=\}[ \t]*))```[ \t]*$/gm;
  let last = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(content))) {
    if (m.index > last) out.push({ kind: "text", text: content.slice(last, m.index) });
    out.push({ kind: "fence", lang: m[1].toLowerCase(), body: m[2].replace(/\n$/, ""), closed: true });
    last = m.index + m[0].length;
  }
  const rest = content.slice(last);
  const open = rest.match(/^[ \t]*```[ \t]*([\w-]*)[^\n]*(?:\n([\s\S]*))?$/m);
  if (open && open.index !== undefined) {
    if (open.index > 0) out.push({ kind: "text", text: rest.slice(0, open.index) });
    const lang = open[1].toLowerCase();
    const body = open[2] ?? "";
    // A whole drawing whose closing ``` never came: what follows it is prose.
    const end = isVisualLang(lang) ? drawingEnd(body) : null;
    out.push({ kind: "fence", lang, body: end === null ? body : body.slice(0, end), closed: end !== null });
    const after = end === null ? "" : body.slice(end).replace(/^[\s`}]+/, "");
    if (after) out.push({ kind: "text", text: after });
  } else if (rest) out.push({ kind: "text", text: rest });
  return out;
}

/** What a fence holds, by its label, or (for json / unlabelled) by its contents. */
export function fenceKind({ lang, body, closed }: Fence): "drawing" | "instrument" | "code" {
  if (isVisualLang(lang)) return "drawing";
  // An instrument's body is its id; JSON there is a drawing with the wrong label.
  if (INSTRUMENT_LANGS.has(lang)) return body.includes("{") ? "drawing" : "instrument";
  if (!closed || !MAYBE_VISUAL_LANGS.has(lang) || !body.trim().startsWith("{") || !normalize(body).ok) return "code";
  // Code that merely looks like a drawing, such as {nodes: [], edges: []}, stays code.
  const { value, repaired } = readLoose(body);
  return !repaired || VISUAL_TYPES.has(String((value as { type?: unknown }).type).toLowerCase()) ? "drawing" : "code";
}

export const CUT_OFF = "the reply ended before it was finished";

export interface FailedDrawing extends Fence {
  error: string;
}

/** The drawings in a finished reply that can't be drawn. */
export function failedDrawings(text: string): FailedDrawing[] {
  return splitFences(text).flatMap((s) => {
    if (s.kind !== "fence" || !s.body.trim() || fenceKind(s) !== "drawing") return [];
    if (!s.closed) return [{ ...s, error: CUT_OFF }];
    const r = normalize(s.body, s.lang);
    return r.ok ? [] : [{ ...s, error: r.error }];
  });
}

/** `text` with the drawing `before` replaced, and nothing outside a fence touched. Mirrors `swap` in agent/redraw.rs. */
export function swapDrawing(text: string, before: string, after: string): string {
  const parts = text.split(before);
  return parts.slice(1).reduce((out, part) => {
    const label = /(?:^|\n)[ \t]*```([^\n]*)\n$/.exec(out)?.[1];
    // Up to its closing ```, or to the end of a reply that was cut off.
    const whole = label !== undefined && (/^\s*```/.test(part) || (part === "" && label.trim() !== ""));
    return out + (whole ? after : before) + part;
  }, parts[0]);
}

/** The text to put in place of a failed drawing, from a model's answer, or null if that can't be drawn either. */
export function replacementFor(failed: FailedDrawing, answer: string): string | null {
  const fence = splitFences(answer).find((s): s is Fence => s.kind === "fence" && s.body.includes("{"));
  if (fence && !fence.closed) return null;
  const body = (fence?.body ?? answer).trim();
  if (body.includes("```") || !normalize(body, failed.lang).ok) return null;
  return failed.closed ? body : `${body}\n\`\`\``;
}

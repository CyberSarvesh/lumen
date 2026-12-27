// A quiz card arrives straight from the AI's tool call, so any field can be
// missing or the wrong type. This makes it safe to draw, or says no card.

import type { CheckCardData } from "../types/lumen";

type Loose = Record<string, unknown>;
const text = (v: unknown): string => (typeof v === "string" ? v.trim() : typeof v === "number" ? String(v) : "");

export function normalizeCheckCard(raw: unknown): CheckCardData | null {
  if (typeof raw !== "object" || raw === null) return null;
  const r = raw as Loose;
  const prompt = text(r.prompt) || text(r.question) || text(r.text);
  if (!prompt) return null;
  const options = Array.isArray(r.options) ? r.options.map(text).filter(Boolean) : [];
  const kindIn = text(r.kind).toLowerCase();
  const kind: CheckCardData["kind"] = kindIn === "numeric" || kindIn === "predict" || kindIn === "mcq" ? kindIn : options.length ? "mcq" : "numeric";
  return {
    id: text(r.id) || `card-${Math.random().toString(36).slice(2, 10)}`,
    concept_id: text(r.concept_id) || text(r.concept),
    kind,
    prompt,
    options: options.length ? options : undefined,
    expected_answer: text(r.expected_answer) || text(r.answer) || undefined,
    misconception_hint: text(r.misconception_hint) || undefined,
    misconception_answer: text(r.misconception_answer) || undefined,
  };
}

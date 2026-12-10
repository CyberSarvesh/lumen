// Keep what you learned: when a lesson reaches a natural end, offer to save it
// to the vault, as a new note or as a suggested update to the idea's note.
import type { ConceptNode, TutorTurn, VaultNote } from "../types/lumen";

export type KeepOffer =
  | { kind: "create"; concept: ConceptNode }
  | { kind: "update"; concept: ConceptNode; note: VaultNote }
  | { kind: "saved"; concept: ConceptNode; path: string; title: string; pending: boolean };

const VAULT_WRITES = new Set(["vault_create_note", "vault_suggest_edit"]);

/** The note that belongs to an idea: linked by concept id, or titled after it. */
export function noteFor(concept: ConceptNode, vault: VaultNote[]): VaultNote | undefined {
  return (
    vault.find((n) => n.concept === concept.id) ??
    vault.find((n) => n.title.trim().toLowerCase() === concept.name.trim().toLowerCase())
  );
}

/**
 * What to offer at the end of the turns so far, or null. A lesson has reached
 * an end once the tutor saved a session summary, or the learner answered a
 * check on the lesson's idea correctly. A vault write after that point means
 * it has been kept already: say so (and where) instead of offering again.
 */
export function keepOffer(turns: TutorTurn[], focus: ConceptNode | null, vault: VaultNote[]): KeepOffer | null {
  if (!focus) return null;
  let endAt = -1;
  turns.forEach((t, i) => {
    const summary = t.tools.some((c) => c.name === "save_session_summary" && c.done && !c.isError);
    const passed = t.checkCard?.answered && t.checkCard.correct && t.checkCard.concept_id === focus.id;
    if (summary || passed) endAt = i;
  });
  if (endAt < 0) return null;
  for (let i = turns.length - 1; i >= 0; i--) {
    const w = turns[i].tools.find((c) => VAULT_WRITES.has(c.name) && c.done && !c.isError);
    if (!w) continue;
    // A write from an earlier lesson on another idea doesn't count.
    const out = (w.output ?? {}) as { path?: string; title?: string };
    const inp = w.input as { path?: string; title?: string; concept_id?: string };
    const path = out.path ?? inp.path ?? "";
    const note = vault.find((n) => n.path === path);
    const about = inp.concept_id === focus.id || note?.concept === focus.id || noteFor(focus, vault)?.path === path;
    if (about && i >= endAt - 6) {
      return {
        kind: "saved",
        concept: focus,
        path,
        title: note?.title ?? out.title ?? inp.title ?? focus.name,
        pending: w.name === "vault_suggest_edit",
      };
    }
  }
  const note = noteFor(focus, vault);
  return note ? { kind: "update", concept: focus, note } : { kind: "create", concept: focus };
}

/** The request the tutor gets: it writes through the vault tools, so nothing changes unreviewed. */
export function keepRequest(o: Exclude<KeepOffer, { kind: "saved" }>): string {
  if (o.kind === "create") {
    return (
      `Save what we just covered about ${o.concept.name} as a new vault note with vault_create_note ` +
      `(concept_id ${o.concept.id}): the idea in plain words, one worked example from this lesson, ` +
      `and [[links]] to the ideas it rests on. Keep it short.`
    );
  }
  return (
    `Read my vault note \`${o.note.path}\` with vault_read, then use vault_suggest_edit to add what we just ` +
    `covered about ${o.concept.name} that it doesn't say yet. Keep my wording where it's right.`
  );
}

/**
 * The opening of a note, for a glance: its first paragraphs of prose (not
 * headings, maths blocks, code or lists), with [[links]] read as plain words,
 * cut at a sentence end near `max` characters. Empty if the note has no prose.
 */
export function noteExcerpt(body: string, max = 280): string {
  const blocks = body.replace(/\r\n/g, "\n").split(/\n\s*\n/);
  const prose: string[] = [];
  let inFence = false;
  for (const raw of blocks) {
    const b = raw.trim();
    if (!b) continue;
    const fences = (b.match(/^(```|\$\$)/gm) ?? []).length;
    if (inFence || /^(```|\$\$)/.test(b)) {
      if (fences % 2 === 1) inFence = !inFence;
      continue;
    }
    if (/^(#{1,6}\s|[-*+]\s|\d+\.\s|>|\||<)/.test(b)) continue;
    prose.push(b.replace(/\s*\n\s*/g, " "));
    if (prose.join(" ").length >= max) break;
  }
  const text = prose
    .join(" ")
    .replace(/\[\[([^\]|]+)\|([^\]]+)\]\]/g, "$2")
    .replace(/\[\[([^\]]+)\]\]/g, "$1");
  if (text.length <= max) return text;
  const cut = text.slice(0, max);
  const end = Math.max(cut.lastIndexOf(". "), cut.lastIndexOf("? "), cut.lastIndexOf("! "));
  if (end > max * 0.3) return cut.slice(0, end + 1);
  return cut.slice(0, cut.lastIndexOf(" ")).replace(/[,;:]$/, "") + "…";
}

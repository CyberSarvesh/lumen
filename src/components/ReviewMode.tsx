// Review: a quiet room for ideas that are fading. One card at a time: recall
// what you can, reveal, then say honestly how it went. Each answer goes to the
// Assessor like any other check, so the map brightens (or doesn't) as you go.
import React, { useCallback, useEffect, useMemo, useState } from "react";
import { FileText, Flame, MessageCircleQuestion, X } from "lucide-react";
import { RichMarkdown } from "../lib/markdown";
import type { ConceptNode } from "../types/lumen";
import { masteryColor, masteryWord } from "../lib/light";

export type ReviewRating = "Forgot" | "Shaky" | "Got it";
const RATINGS: { r: ReviewRating; key: string; hint: string }[] = [
  { r: "Forgot", key: "1", hint: "It's gone" },
  { r: "Shaky", key: "2", hint: "Some of it" },
  { r: "Got it", key: "3", hint: "Clear" },
];

interface Result {
  id: string;
  name: string;
  rating: ReviewRating;
  before: number;
  after: number;
}

interface ReviewModeProps {
  concepts: ConceptNode[];
  onGrade: (c: ConceptNode, r: ReviewRating) => Promise<number | null>;
  onClose: () => void;
  onQuiz: (names: string[]) => void;
  canAsk: boolean;
  /** Names of each concept's prerequisites, as recall cues. */
  cues: (id: string) => string[];
  /** Your own note on an idea, shown once you reveal: you wrote it, so it's the answer that sticks. */
  noteOf?: (id: string) => { path: string; title: string; excerpt: string } | null;
  onOpenNote?: (path: string) => void;
}

const SUBJECT: Record<string, string> = { maths: "Mathematics", physics: "Physics", ai: "AI & ML" };

const STREAK_KEY = "lumen.reviewStreak";
const today = () => new Date().toISOString().slice(0, 10);

function bumpStreak(): number {
  let s = { last: "", days: 0 };
  try {
    s = { ...s, ...JSON.parse(localStorage.getItem(STREAK_KEY) ?? "{}") };
  } catch {
    /* fresh */
  }
  const t = today();
  if (s.last === t) return s.days;
  const yesterday = new Date(Date.now() - 864e5).toISOString().slice(0, 10);
  const days = s.last === yesterday ? s.days + 1 : 1;
  localStorage.setItem(STREAK_KEY, JSON.stringify({ last: t, days }));
  return days;
}

export function readStreak(): number {
  try {
    const s = JSON.parse(localStorage.getItem(STREAK_KEY) ?? "{}");
    const yesterday = new Date(Date.now() - 864e5).toISOString().slice(0, 10);
    return s.last === today() || s.last === yesterday ? s.days ?? 0 : 0;
  } catch {
    return 0;
  }
}

export const ReviewMode: React.FC<ReviewModeProps> = ({
  concepts,
  onGrade,
  onClose,
  onQuiz,
  canAsk,
  cues,
  noteOf,
  onOpenNote,
}) => {
  // Freeze the deck when the room opens, so grading doesn't reshuffle it.
  const [deck] = useState(() =>
    [...concepts].sort((a, b) => b.importance - a.importance || a.mastery - b.mastery)
  );
  const [i, setI] = useState(0);
  const [revealed, setRevealed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [results, setResults] = useState<Result[]>([]);
  const [streak, setStreak] = useState(readStreak);
  const card = deck[i];
  const done = i >= deck.length;

  const rate = useCallback(
    async (r: ReviewRating) => {
      if (!card || !revealed || busy) return;
      setBusy(true);
      const after = await onGrade(card, r);
      setResults((xs) => [...xs, { id: card.id, name: card.name, rating: r, before: card.mastery, after: after ?? card.mastery }]);
      setBusy(false);
      setRevealed(false);
      setI((n) => n + 1);
      if (i + 1 >= deck.length) setStreak(bumpStreak());
    },
    [card, revealed, busy, onGrade, i, deck.length]
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
        return;
      }
      if (done) return;
      if ((e.key === " " || e.key === "Enter") && !revealed) {
        e.preventDefault();
        setRevealed(true);
        return;
      }
      const hit = RATINGS.find((x) => x.key === e.key);
      if (hit && revealed) {
        e.preventDefault();
        rate(hit.r);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [done, revealed, rate, onClose]);

  const progress = deck.length ? Math.min(i, deck.length) / deck.length : 1;
  const R = 22;
  const C = 2 * Math.PI * R;
  const weak = useMemo(() => results.filter((r) => r.rating !== "Got it").map((r) => r.name), [results]);
  const cueNames = card ? cues(card.id).slice(0, 4) : [];
  const note = card && revealed ? noteOf?.(card.id) ?? null : null;

  return (
    <div className="review" role="dialog" aria-modal="true" aria-label="Review what's fading">
      <header className="review-head">
        <svg className="review-ring" viewBox="0 0 56 56" aria-hidden="true">
          <circle cx="28" cy="28" r={R} className="review-ring-track" />
          <circle
            cx="28"
            cy="28"
            r={R}
            className="review-ring-fill"
            strokeDasharray={C}
            strokeDashoffset={C * (1 - progress)}
          />
        </svg>
        <div>
          <p className="review-k">Review</p>
          <p className="review-count">
            {done ? `${deck.length} fading ideas, all reviewed` : `${i + 1} of ${deck.length} fading ideas`}
          </p>
        </div>
        {streak > 0 && (
          <span className="review-streak" title="Days in a row you've reviewed">
            <Flame size={14} /> {streak} day{streak > 1 ? "s" : ""}
          </span>
        )}
        <button type="button" className="icon-btn review-close" onClick={onClose} aria-label="Close review">
          <X size={18} />
        </button>
      </header>

      {deck.length === 0 ? (
        <div className="review-empty">
          <p className="review-name">Nothing is fading.</p>
          <p className="review-sub">Every idea you've learned is still warm. Come back when the map says otherwise.</p>
        </div>
      ) : !done ? (
        <div className="review-stage">
          <article
            key={card.id}
            className={`review-card ${revealed ? "is-revealed" : ""}`}
            style={{ ["--c" as string]: masteryColor(card.mastery) }}
          >
            <p className="review-meta">
              <span className="review-dot" /> {SUBJECT[card.subject] ?? card.subject} · {Math.round(card.mastery * 100)}%, {masteryWord(card.mastery)}
            </p>
            <h2 className="review-name">{card.name}</h2>
            {!revealed ? (
              <>
                <p className="review-prompt">What is it, and why does it matter? Say it to yourself first.</p>
                {cueNames.length > 0 && <p className="review-cues">It rests on {cueNames.join(", ")}.</p>}
                <button type="button" className="btn btn-primary review-reveal" onClick={() => setRevealed(true)}>
                  Reveal <kbd>Space</kbd>
                </button>
              </>
            ) : (
              <>
                <p className="review-desc">{card.description || "No description yet. Judge by what you could say about it."}</p>
                {note && note.excerpt && (
                  <figure className="review-note">
                    <figcaption>
                      <FileText size={13} /> From your note
                      {onOpenNote && (
                        <button type="button" className="link-btn" onClick={() => onOpenNote(note.path)}>
                          Open {note.title}
                        </button>
                      )}
                    </figcaption>
                    <RichMarkdown content={note.excerpt} className="review-note-text" />
                  </figure>
                )}
                <p className="review-ask">How did your recall compare?</p>
                <div className="review-rates">
                  {RATINGS.map((x) => (
                    <button
                      key={x.r}
                      type="button"
                      className={`review-rate is-${x.r.replace(" ", "").toLowerCase()}`}
                      disabled={busy}
                      onClick={() => rate(x.r)}
                    >
                      <kbd>{x.key}</kbd>
                      <b>{x.r}</b>
                      <span>{x.hint}</span>
                    </button>
                  ))}
                </div>
              </>
            )}
          </article>
        </div>
      ) : (
        <div className="review-stage">
          <article className="review-card review-summary">
            <h2 className="review-name">Reviewed {results.length}</h2>
            <p className="review-sub">
              {results.filter((r) => r.rating === "Got it").length} clear,{" "}
              {results.filter((r) => r.rating === "Shaky").length} shaky,{" "}
              {results.filter((r) => r.rating === "Forgot").length} forgotten.
            </p>
            <ul className="review-results">
              {results.map((r) => (
                <li key={r.id}>
                  <span className="review-res-name">{r.name}</span>
                  <span className="review-bar">
                    <i style={{ width: `${r.before * 100}%`, background: masteryColor(r.before) }} />
                    <i
                      className="is-after"
                      style={{ width: `${r.after * 100}%`, background: masteryColor(r.after) }}
                    />
                  </span>
                  <span className="review-res-pct">
                    {Math.round(r.before * 100)} → {Math.round(r.after * 100)}%
                  </span>
                </li>
              ))}
            </ul>
            <div className="review-end">
              {weak.length > 0 && (
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={!canAsk}
                  title={canAsk ? undefined : "The tutor runs in the desktop app"}
                  onClick={() => onQuiz(weak)}
                >
                  <MessageCircleQuestion size={15} /> Ask the tutor to quiz me on the {weak.length} shaky
                </button>
              )}
              <button type="button" className="btn" onClick={onClose}>
                Back to the map
              </button>
            </div>
          </article>
        </div>
      )}
    </div>
  );
};

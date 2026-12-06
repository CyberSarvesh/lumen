import React, { useState } from "react";
import type { AssessorOutcome, CheckCardData } from "../types/lumen";
import { RichMarkdown } from "../lib/markdown";

interface CheckCardProps {
  card: CheckCardData;
  /** Sends the answer to the Rust Assessor, which grades it; resolves to its verdict. */
  onSubmit: (card: CheckCardData, answer: string) => Promise<AssessorOutcome | null>;
}

type Verdict = "correct" | "incorrect" | "ungraded" | "error";

export const CheckCard: React.FC<CheckCardProps> = ({ card, onSubmit }) => {
  const [numericVal, setNumericVal] = useState("");
  const [submitted, setSubmitted] = useState(Boolean(card.answered));
  const [pending, setPending] = useState(false);
  const [verdict, setVerdict] = useState<Verdict | null>(
    card.answered ? (card.correct ? "correct" : "incorrect") : null
  );

  const evaluate = async (answer: string) => {
    if (submitted) return;
    setSubmitted(true);
    setPending(true);
    const outcome = await onSubmit(card, answer);
    setPending(false);
    setVerdict(
      !outcome ? "error" : !outcome.graded ? "ungraded" : outcome.correct ? "correct" : "incorrect"
    );
  };

  return (
    <div className="check-card">
      <div className="check-card-header">
        <span>Check · {card.kind}</span>
        <span className="mono">{card.concept_id}</span>
      </div>
      <RichMarkdown content={card.prompt} />

      {card.options && card.options.length > 0 ? (
        <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
          {card.options.map((opt) => (
            <button
              key={opt}
              type="button"
              className="check-option"
              disabled={submitted}
              onClick={() => evaluate(opt)}
            >
              {opt}
            </button>
          ))}
        </div>
      ) : (
        <form
          className="composer-row"
          onSubmit={(e) => {
            e.preventDefault();
            if (numericVal.trim()) evaluate(numericVal.trim());
          }}
        >
          <input
            value={numericVal}
            disabled={submitted}
            onChange={(e) => setNumericVal(e.target.value)}
            placeholder={card.kind === "numeric" ? "Enter a number..." : "Write your prediction..."}
          />
          <button type="submit" className="btn-primary-sm" disabled={submitted || !numericVal.trim()}>
            Check
          </button>
        </form>
      )}

      {pending && <div style={{ fontSize: 12, color: "var(--text-muted)" }}>Assessing…</div>}
      {verdict && (
        <div
          style={{
            fontSize: 12,
            fontWeight: 500,
            color:
              verdict === "correct"
                ? "var(--accent-teal)"
                : verdict === "incorrect" || verdict === "error"
                  ? "var(--accent-danger)"
                  : "var(--text-muted)",
          }}
        >
          {VERDICT_TEXT[verdict]}
        </div>
      )}
    </div>
  );
};

const VERDICT_TEXT: Record<Verdict, string> = {
  correct: "✓ Correct. Logged in Relate in one Assessor transaction.",
  incorrect: "✗ Not quite. Logged in Relate; Lumen will help clarify this.",
  ungraded: "Logged in Relate. No answer key, so Lumen will review it with you.",
  error: "Couldn't record this answer. Lumen will still respond to it.",
};

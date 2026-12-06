import React, { useState } from "react";
import type { CheckCardData } from "../types/lumen";
import { RichMarkdown } from "../lib/markdown";

interface CheckCardProps {
  card: CheckCardData;
  onSubmit: (card: CheckCardData, answer: string, correct: boolean) => void;
}

export const CheckCard: React.FC<CheckCardProps> = ({ card, onSubmit }) => {
  const [numericVal, setNumericVal] = useState("");
  const [submitted, setSubmitted] = useState(Boolean(card.answered));
  const [wasCorrect, setWasCorrect] = useState(Boolean(card.correct));

  const evaluate = (answer: string) => {
    if (submitted) return;
    let isCorrect = false;
    if (card.expected_answer) {
      const exp = card.expected_answer.trim().toLowerCase();
      const got = answer.trim().toLowerCase();
      if (card.kind === "numeric") {
        const a = parseFloat(got);
        const b = parseFloat(exp);
        isCorrect = Number.isFinite(a) && Number.isFinite(b) ? Math.abs(a - b) < 0.05 : got === exp;
      } else {
        isCorrect = got === exp || got.includes(exp) || exp.includes(got);
      }
    }
    setSubmitted(true);
    setWasCorrect(isCorrect);
    onSubmit(card, answer, isCorrect);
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

      {submitted && (
        <div
          style={{
            fontSize: 12,
            fontWeight: 500,
            color: wasCorrect ? "var(--accent-teal)" : "var(--accent-danger)",
          }}
        >
          {wasCorrect
            ? "✓ Logged as correct via Assessor transaction in Relate."
            : "✗ Logged in Relate — Lumen will help clarify this misconception."}
        </div>
      )}
    </div>
  );
};

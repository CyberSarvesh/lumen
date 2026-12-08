import React, { useId, useState } from "react";
import type { AssessorOutcome, CheckCardData } from "../types/lumen";
import { RichMarkdown } from "../lib/markdown";

export interface CheckAnswer {
  answer: string;
  confidence: number; // 0..1
  reasoning: string;
  unsure: boolean;
}

interface CheckCardProps {
  card: CheckCardData;
  /** Sends the answer to the Rust Assessor, which grades it; resolves to its verdict. */
  onSubmit: (card: CheckCardData, answer: CheckAnswer) => Promise<AssessorOutcome | null>;
  disabled?: boolean;
}

const UNSURE = "I'm not sure yet";

const KIND_TITLE: Record<string, string> = {
  mcq: "Choose one",
  numeric: "Work it out",
  predict: "Predict first",
};

/** Words for the confidence slider, so the number means something. */
function sureness(c: number) {
  if (c < 0.2) return "Guessing";
  if (c < 0.45) return "Unsure";
  if (c < 0.7) return "Fairly sure";
  if (c < 0.9) return "Sure";
  return "Certain";
}

type Verdict = "correct" | "incorrect" | "unsure" | "ungraded" | "error";

export const CheckCard: React.FC<CheckCardProps> = ({ card, onSubmit, disabled = false }) => {
  const uid = useId();
  const hasOptions = Boolean(card.options && card.options.length > 0);
  const [choice, setChoice] = useState<string | null>(null);
  const [typed, setTyped] = useState("");
  const [confidence, setConfidence] = useState(0.5);
  const [reasoning, setReasoning] = useState("");
  const [pending, setPending] = useState(false);
  const [verdict, setVerdict] = useState<Verdict | null>(
    card.answered ? (card.correct ? "correct" : "incorrect") : null
  );
  const [outcome, setOutcome] = useState<AssessorOutcome | null>(null);

  const answer = hasOptions ? choice : typed.trim() || null;
  const unsure = answer === UNSURE;
  const locked = verdict !== null || pending || disabled;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!answer || locked) return;
    setPending(true);
    const out = await onSubmit(card, { answer, confidence, reasoning, unsure });
    setPending(false);
    setOutcome(out);
    setVerdict(
      !out
        ? "error"
        : unsure
          ? "unsure"
          : !out.graded
            ? "ungraded"
            : out.correct
              ? "correct"
              : "incorrect"
    );
  };

  const options = hasOptions ? [...card.options!, UNSURE] : [];

  return (
    <form className={`check ${verdict ? `check-${verdict}` : ""}`} onSubmit={submit}>
      <p className="check-kind">{KIND_TITLE[card.kind] ?? "Check"}</p>
      <div className="check-prompt">
        <RichMarkdown content={card.prompt} />
      </div>

      {hasOptions ? (
        <fieldset className="check-options" disabled={locked}>
          <legend className="sr-only">Your answer</legend>
          {options.map((opt, i) => (
            <label
              key={opt}
              data-letter={opt === UNSURE ? "?" : String.fromCharCode(65 + i)}
              className={`check-option ${choice === opt ? "is-chosen" : ""} ${
                opt === UNSURE ? "is-unsure" : ""
              }`}
            >
              <input
                type="radio"
                name={`${uid}-choice`}
                value={opt}
                checked={choice === opt}
                onChange={() => setChoice(opt)}
              />
              <span className="check-option-text">
                <RichMarkdown content={opt} />
              </span>
            </label>
          ))}
        </fieldset>
      ) : (
        <div className="check-typed">
          <label htmlFor={`${uid}-typed`} className="sr-only">
            Your answer
          </label>
          <input
            id={`${uid}-typed`}
            value={typed}
            disabled={locked}
            inputMode={card.kind === "numeric" ? "decimal" : "text"}
            placeholder={card.kind === "numeric" ? "Your number" : "Your prediction"}
            onChange={(e) => setTyped(e.target.value)}
          />
          <button
            type="button"
            className="btn btn-quiet"
            disabled={locked}
            onClick={() => setTyped(UNSURE)}
          >
            {UNSURE}
          </button>
        </div>
      )}

      {!unsure && (
        <div className="check-sure">
          <label htmlFor={`${uid}-sure`}>How sure are you?</label>
          <input
            id={`${uid}-sure`}
            type="range"
            min={0}
            max={1}
            step={0.05}
            value={confidence}
            disabled={locked}
            onChange={(e) => setConfidence(Number(e.target.value))}
            style={{ ["--fill" as string]: `${confidence * 100}%` }}
            aria-valuetext={sureness(confidence)}
          />
          <output htmlFor={`${uid}-sure`}>{sureness(confidence)}</output>
        </div>
      )}

      <div className="check-reason">
        <label htmlFor={`${uid}-why`}>Why do you think so?</label>
        <textarea
          id={`${uid}-why`}
          rows={2}
          value={reasoning}
          disabled={locked}
          placeholder="Optional. Your reasoning helps Lumen find where an idea went wrong."
          onChange={(e) => setReasoning(e.target.value)}
        />
      </div>

      {verdict === null ? (
        <div className="check-actions">
          <button type="submit" className={`btn btn-primary ${pending ? "is-pending" : ""}`} disabled={!answer || locked}>
            {pending ? "Checking…" : "Check my answer"}
          </button>
          {disabled && <span className="check-note">Checks are graded in the desktop app.</span>}
        </div>
      ) : (
        <p className={`check-verdict is-${verdict}`} role="status">
          {verdictText(verdict, card, outcome)}
        </p>
      )}
    </form>
  );
};

function verdictText(v: Verdict, card: CheckCardData, out: AssessorOutcome | null): string {
  const pct = out ? `${Math.round(out.new_mastery * 100)}%` : "";
  const name = card.concept_id;
  switch (v) {
    case "correct":
      return `Right. ${name} brightens to ${pct}.`;
    case "incorrect":
      return out?.misconception_recorded
        ? `Not quite. Lumen has marked the idea behind this answer on your map, and will work through it with you.`
        : `Not quite. ${name} is at ${pct}; Lumen will walk through it with you.`;
    case "unsure":
      return "That's a fair answer. Lumen will build this up with you from what you do know.";
    case "ungraded":
      return "Saved. There's no answer key for this one, so Lumen will read your answer and reply.";
    case "error":
      return "This answer wasn't saved. Lumen will still reply to it.";
  }
}

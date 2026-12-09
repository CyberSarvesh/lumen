import React, { useEffect, useId, useRef, useState } from "react";
import { Keyboard, Sparkles, Split } from "lucide-react";
import type { AssessorOutcome, CheckCardData } from "../types/lumen";
import { RichMarkdown } from "../lib/markdown";
import { masteryColor } from "../lib/light";
import { recordCalibration } from "../lib/calibration";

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
  /** The newest unanswered check owns the keyboard (1-9 / A-D, 0 or ?, Enter). */
  active?: boolean;
  conceptName?: string;
  /** Names of ideas that became ready when this concept went from `from` to `to`. */
  nowReady?: (conceptId: string, from: number, to: number) => string[];
  /** Ask the tutor something about this check (e.g. "show me the difference"). */
  onAsk?: (text: string) => void;
  canAsk?: boolean;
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

const SPARKS = 16;

export const CheckCard: React.FC<CheckCardProps> = ({
  card,
  onSubmit,
  disabled = false,
  active = false,
  conceptName,
  nowReady,
  onAsk,
  canAsk = false,
}) => {
  const uid = useId();
  const formRef = useRef<HTMLFormElement>(null);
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
  const [ready, setReady] = useState<string[]>([]);
  const [asked, setAsked] = useState(false);

  const answer = hasOptions ? choice : typed.trim() || null;
  const unsure = answer === UNSURE;
  const locked = verdict !== null || pending || disabled;
  const options = hasOptions ? [...card.options!, UNSURE] : [];
  const name = conceptName ?? card.concept_id;

  // Keyboard answering, only for the live check and never while typing.
  useEffect(() => {
    if (!active || locked) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const t = e.target as HTMLElement | null;
      const typing =
        t && (t.tagName === "TEXTAREA" || (t.tagName === "INPUT" && (t as HTMLInputElement).type !== "radio" && (t as HTMLInputElement).type !== "range") || t.isContentEditable);
      if (typing || document.querySelector(".palette, .modal-backdrop, .review, .tour")) return;
      if (e.key === "Enter") {
        if (answer) {
          e.preventDefault();
          formRef.current?.requestSubmit();
        }
        return;
      }
      if (!hasOptions) return;
      const k = e.key.toLowerCase();
      let idx = -1;
      if (/^[1-9]$/.test(k)) idx = Number(k) - 1;
      else if (/^[a-h]$/.test(k)) idx = k.charCodeAt(0) - 97;
      if (k === "0" || k === "?") {
        e.preventDefault();
        setChoice(UNSURE);
        return;
      }
      if (idx >= 0 && idx < card.options!.length) {
        e.preventDefault();
        setChoice(card.options![idx]);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [active, locked, hasOptions, answer, card.options]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!answer || locked) return;
    setPending(true);
    const out = await onSubmit(card, { answer, confidence, reasoning, unsure });
    setPending(false);
    setOutcome(out);
    const v: Verdict = !out ? "error" : unsure ? "unsure" : !out.graded ? "ungraded" : out.correct ? "correct" : "incorrect";
    setVerdict(v);
    if (out && out.graded && !unsure) {
      recordCalibration({ confidence, correct: out.correct, concept: card.concept_id });
    }
    if (out && v === "correct" && nowReady) {
      setReady(nowReady(card.concept_id, out.new_mastery - out.mastery_delta, out.new_mastery));
    }
  };

  const before = outcome ? Math.max(0, outcome.new_mastery - outcome.mastery_delta) : 0;
  const after = outcome?.new_mastery ?? 0;

  return (
    <form ref={formRef} className={`check ${verdict ? `check-${verdict}` : ""} ${active && !locked ? "is-live" : ""}`} onSubmit={submit}>
      <p className="check-kind">
        {KIND_TITLE[card.kind] ?? "Check"}
        {active && !locked && hasOptions && (
          <span className="check-keys" title="Press a number or letter to choose, 0 for not sure, Enter to check">
            <Keyboard size={12} /> 1–{card.options!.length} · 0 · Enter
          </span>
        )}
      </p>
      <div className="check-prompt">
        <RichMarkdown content={card.prompt} />
      </div>

      {hasOptions ? (
        <fieldset className="check-options" disabled={locked}>
          <legend className="sr-only">Your answer</legend>
          {options.map((opt, i) => {
            const isExpected = verdict === "incorrect" && card.expected_answer && norm(opt) === norm(card.expected_answer);
            return (
              <label
                key={opt}
                data-letter={opt === UNSURE ? "?" : String(i + 1)}
                className={`check-option ${choice === opt ? "is-chosen" : ""} ${opt === UNSURE ? "is-unsure" : ""} ${
                  isExpected ? "is-expected" : ""
                }`}
              >
                <input
                  type="radio"
                  name={`${uid}-choice`}
                  aria-label={speakable(opt)}
                  value={opt}
                  checked={choice === opt}
                  onChange={() => setChoice(opt)}
                />
                <span className="check-option-text" aria-hidden="true">
                  <RichMarkdown content={opt} />
                </span>
              </label>
            );
          })}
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
          <button type="button" className="btn btn-quiet" disabled={locked} onClick={() => setTyped(UNSURE)}>
            {UNSURE}
          </button>
        </div>
      )}

      {!unsure && verdict === null && (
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

      {verdict === null && (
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
      )}

      {verdict === null ? (
        <div className="check-actions">
          <button type="submit" className={`btn btn-primary ${pending ? "is-pending" : ""}`} disabled={!answer || locked}>
            {pending ? "Checking…" : "Check my answer"}
          </button>
          {disabled && <span className="check-note">Checks are graded in the desktop app.</span>}
        </div>
      ) : (
        <>
          <p className={`check-verdict is-${verdict}`} role="status">
            {verdictText(verdict, name, outcome)}
          </p>

          {verdict === "correct" && outcome && (
            <div className="check-reward" aria-hidden="true">
              <div className="check-burst">
                {Array.from({ length: SPARKS }, (_, i) => (
                  <i key={i} style={{ ["--a" as string]: `${(360 / SPARKS) * i}deg`, ["--d" as string]: `${40 + (i % 3) * 18}px` }} />
                ))}
              </div>
              <div className="check-heat">
                <span className="check-heat-base" style={{ width: `${before * 100}%`, background: masteryColor(before) }} />
                <span
                  className="check-heat-gain"
                  style={{ left: `${before * 100}%`, width: `${Math.max(0, after - before) * 100}%`, background: masteryColor(after) }}
                />
              </div>
              <p className="check-heat-label">
                {Math.round(before * 100)}% → <b style={{ color: masteryColor(after) }}>{Math.round(after * 100)}%</b>
                {calibrationNote(confidence, true)}
              </p>
            </div>
          )}

          {verdict === "correct" && ready.length > 0 && (
            <p className="check-ready">
              <Sparkles size={14} /> Now ready: <b>{ready.join(", ")}</b>
            </p>
          )}

          {verdict === "incorrect" && (
            <div className="check-reveal">
              {card.expected_answer && (
                <div className="check-reveal-row">
                  <span className="check-reveal-k">The answer</span>
                  <RichMarkdown content={card.expected_answer} />
                </div>
              )}
              {card.misconception_hint && (
                <div className="check-reveal-row">
                  <span className="check-reveal-k">What tripped you</span>
                  <p>{card.misconception_hint}</p>
                </div>
              )}
              {calibrationNote(confidence, false) && <p className="check-reveal-cal">{calibrationNote(confidence, false)}</p>}
              {onAsk && (
                <button
                  type="button"
                  className="btn btn-ghost check-diff"
                  disabled={!canAsk || asked}
                  title={canAsk ? undefined : "The tutor runs in the desktop app"}
                  onClick={() => {
                    setAsked(true);
                    onAsk(
                      `I answered "${answer}" but the answer was "${card.expected_answer ?? "different"}". Show me the difference between the two, step by step, and use an instrument if it helps.`
                    );
                  }}
                >
                  <Split size={14} /> {asked ? "Asked" : "Show me the difference"}
                </button>
              )}
            </div>
          )}
        </>
      )}
    </form>
  );
};

function norm(s: string) {
  return s.replace(/\s+/g, " ").trim().toLowerCase();
}

/** A word on how the sureness matched the result: the seed of calibration. */
function calibrationNote(confidence: number, correct: boolean): string {
  if (correct && confidence < 0.45) return " · You knew more than you thought.";
  if (correct && confidence >= 0.7) return " · Sure, and right.";
  if (!correct && confidence >= 0.7) return "You felt sure on this one. That's the most useful kind of wrong: it shows exactly where to look.";
  return "";
}

function verdictText(v: Verdict, name: string, out: AssessorOutcome | null): string {
  const pct = out ? `${Math.round(out.new_mastery * 100)}%` : "";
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

/**
 * KaTeX's accessibility tree reads "f′(3)=9 and f(3)=9" as a jumble of
 * characters. Give each option a spoken label instead.
 */
function speakable(s: string): string {
  const tex = (m: string) =>
    m
      .replace(/\\frac\{([^}]*)\}\{([^}]*)\}/g, " $1 over $2 ")
      .replace(/\^\{?2\}?/g, " squared ")
      .replace(/\^\{?3\}?/g, " cubed ")
      .replace(/\^\{([^}]*)\}|\^(\w)/g, (_, a, b) => ` to the ${a ?? b} `)
      .replace(/_\{([^}]*)\}|_(\w)/g, (_, a, b) => ` sub ${a ?? b} `)
      .replace(/(\w)'/g, "$1 prime ")
      .replace(/\\(cdot|times)/g, " times ")
      .replace(/\\(eta|theta|nabla|alpha|lambda|sigma|mu|pi)/g, " $1 ")
      .replace(/\\[a-zA-Z]+/g, " ")
      .replace(/([a-zA-Z])\s*\(/g, "$1 of (")
      .replace(/=/g, " equals ")
      .replace(/[{}()]/g, " ");
  return s
    .replace(/\$\$?([^$]+)\$\$?/g, (_, m: string) => tex(m))
    .replace(/\s+/g, " ")
    .trim();
}

import React, { useState } from "react";
import { Eye } from "lucide-react";
import type { Show } from "../lib/written/types";
import { predictionsFor } from "../lib/predictions";
import { RichMarkdown } from "../lib/markdown";

/**
 * Under an instrument: guess what it is about to do, then watch. The guess is
 * for the learner alone, so nothing here is graded or saved.
 */
export const PredictFirst: React.FC<{
  instrument: string;
  onShow: (shows: Show[]) => void;
  /** Asks the tutor about a guess that was off. */
  onAsk?: (text: string) => void;
}> = ({ instrument, onShow, onAsk }) => {
  const all = predictionsFor(instrument);
  const [at, setAt] = useState<number | null>(null);
  const [guess, setGuess] = useState<string | null>(null);
  if (all.length === 0) return null;
  const p = at === null ? null : all[at % all.length];

  const begin = (n: number) => {
    setAt(n);
    setGuess(null);
    onShow(all[n % all.length].setup);
  };

  if (!p) {
    return (
      <button type="button" className="predict-open" onClick={() => begin(0)}>
        <Eye size={15} strokeWidth={1.7} aria-hidden="true" /> Predict what happens
      </button>
    );
  }
  const right = guess === p.answer;
  return (
    <section className="predict" aria-label="Predict what happens">
      <div className="predict-ask">
        <RichMarkdown content={p.ask} />
      </div>
      <div className="predict-options" role="group" aria-label="Your guess">
        {p.options.map((o) => (
          <button
            key={o}
            type="button"
            className={`${guess === o ? "is-guess" : ""} ${guess && o === p.answer ? "is-answer" : ""}`}
            disabled={guess !== null}
            aria-pressed={guess === o}
            onClick={() => {
              setGuess(o);
              onShow(p.reveal);
            }}
          >
            <RichMarkdown content={o} />
          </button>
        ))}
      </div>
      <div className="predict-after" aria-live="polite">
        {guess ? (
          <RichMarkdown content={`**${right ? "You called it." : "A surprise."}** ${p.why}`} />
        ) : (
          <p className="predict-note">Only a guess: it doesn't change your map.</p>
        )}
        <div className="predict-do">
          {guess && (
            <button type="button" className="btn btn-sm" onClick={() => begin(at! + 1)}>
              Another
            </button>
          )}
          {guess && !right && onAsk && (
            <button type="button" className="btn btn-sm" onClick={() => onAsk(`I guessed "${guess}" to this: ${p.ask} It was "${p.answer}". Help me see why.`)}>
              Ask the tutor why
            </button>
          )}
          <button type="button" className="btn btn-sm btn-quiet" onClick={() => setAt(null)}>
            Close
          </button>
        </div>
      </div>
    </section>
  );
};

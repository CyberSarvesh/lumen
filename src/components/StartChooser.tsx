// The first screen: three pictures, one of them plainly the main one. Anything
// more there is to decide comes after a card, one question at a time.
import React, { useEffect, useState } from "react";
import { ArrowLeft } from "lucide-react";
import { BringArt, LearnArt, LookArt } from "./StartArt";

interface StartChooserProps {
  /** Starting over: there is a map to lose, and the dialog can be closed. */
  again: boolean;
  /** The map there holds something they did. Not known yet: null. */
  theirs: boolean | null;
  /** Maya's sky: the made-up learner. */
  onLook: () => Promise<void>;
  /** An empty map, and a first lesson on this if they said something. */
  onLearn: (stuckOn: string) => Promise<void>;
  onClose: () => void;
  onBringNotes: () => Promise<void>;
  /** Opens the document reader, or Settings when there is no model to read it. */
  onMapDocument: () => void;
  onOpenPack: () => void;
  /** A few questions that light a first map. */
  onFindSky: () => void;
  /** One of them, at once. */
  onFirstStar: () => void;
  /** An empty map, at the list of lessons that need no model. */
  onReadyMade: () => Promise<void>;
  hasModel: boolean;
}

type Step = "sure" | "cards" | "learn" | "bring";

export const StartChooser: React.FC<StartChooserProps> = ({ again, theirs, onLook, onLearn, onClose, onBringNotes, onMapDocument, onOpenPack, onFindSky, onFirstStar, onReadyMade, hasModel }) => {
  const [step, setStep] = useState<Step>(again ? "sure" : "cards");
  const [stuckOn, setStuckOn] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const run = async (action: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await action();
    } catch (err) {
      setError(String(err));
      setBusy(false);
    }
  };
  const back = () => {
    setError(null);
    setStep("cards");
  };
  // Nothing of theirs to lose: nothing to ask.
  useEffect(() => {
    if (theirs === false) setStep((s) => (s === "sure" ? "cards" : s));
  }, [theirs]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || busy) return;
      if (step === "learn" || step === "bring") back();
      else if (again) onClose();
      else return;
      e.preventDefault();
      e.stopPropagation();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [step, busy, again, onClose]);

  return (
    <div className="modal-backdrop" onClick={again && !busy ? onClose : undefined}>
      <div
        className={`modal-card ${step === "cards" ? "is-start" : ""}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby="start-title"
        onClick={(e) => e.stopPropagation()}
      >
        <h3 id="start-title">
          {step === "learn" ? "Where shall we begin?" : step === "bring" ? "What are you bringing?" : step === "sure" ? "Put this map away?" : "Where would you like to start?"}
        </h3>
        {step === "sure" && (
          <>
            <p>
              Your ideas, progress and past answers go with it, and you begin a new one. Your notes and saved lessons stay.
            </p>
            <p>Lumen keeps this map until the next time you start over. You can bring it back in Settings, under Your data.</p>
            <div className="start-actions">
              <button type="button" className="btn-ghost-sm" onClick={onClose}>
                Keep my map
              </button>
              <button type="button" className="btn btn-sm set-danger start-last-action" disabled={theirs === null} onClick={() => setStep("cards")}>
                Put it away
              </button>
            </div>
          </>
        )}

        {step === "cards" && !again && (
          <button type="button" className="start-first" disabled={busy} onClick={onFirstStar}>
            <span className="start-first-star" aria-hidden="true" />
            <span>
              <strong>Light your first star</strong> One question, about 30 seconds. Nothing to set up.
            </span>
          </button>
        )}
        {step === "cards" && (
          <div className="start-row-cards">
            <button type="button" className="start-card" disabled={busy} onClick={() => run(onLook)}>
              <LookArt />
              <strong>Just look around</strong>
              <span>Step into Maya's sky and see where she's stuck.</span>
            </button>
            <button type="button" className="start-card" disabled={busy} onClick={() => setStep("learn")}>
              <LearnArt />
              <strong>Learn something</strong>
              <span>Find out where to begin, or say what you're stuck on.</span>
            </button>
            <button type="button" className="start-card" disabled={busy} onClick={() => setStep("bring")}>
              <BringArt />
              <strong>Bring my own</strong>
              <span>Your notes or a PDF become a sky.</span>
            </button>
          </div>
        )}

        {step === "learn" && (
          <>
          <button type="button" className="start-choice" disabled={busy} onClick={onFindSky}>
            <strong>Find my starting sky</strong>
            <span>Up to 8 quick questions light the ideas you already have. No AI model needed.</span>
          </button>
          <button type="button" className="start-choice" disabled={busy} onClick={() => run(onReadyMade)}>
            <strong>Take a ready-made lesson</strong>
            <span>Five minutes on one idea people often get wrong. No AI model needed.</span>
          </button>
          <form
            className="start-ask"
            onSubmit={(e) => {
              e.preventDefault();
              if (stuckOn.trim()) void run(() => onLearn(stuckOn.trim()));
            }}
          >
            <label htmlFor="start-stuck">Or say what you're stuck on</label>
            <input
              value={stuckOn}
              maxLength={200}
              disabled={busy}
              onChange={(e) => setStuckOn(e.target.value)}
              id="start-stuck"
              placeholder="Derivatives, photosynthesis, why ice floats…"
            />
            {!hasModel && <p>The tutor needs an AI model. You choose one next, and Lumen remembers what you typed.</p>}
            <div className="start-actions">
              <button type="button" className="btn-ghost-sm" onClick={back} disabled={busy}>
                <ArrowLeft size={14} aria-hidden="true" /> Back
              </button>
              <button type="button" className="btn-ghost-sm" onClick={() => run(() => onLearn(""))} disabled={busy}>
                Just give me an empty map
              </button>
              <button type="submit" className="btn-primary-sm" disabled={busy || !stuckOn.trim()}>
                Start
              </button>
            </div>
          </form>
          </>
        )}

        {step === "bring" && (
          <>
            <button type="button" className="start-choice" disabled={busy} onClick={() => run(onBringNotes)}>
              <strong>My notes</strong>
              <span>An Obsidian vault, or any folder of Markdown files.</span>
            </button>
            <button type="button" className="start-choice" disabled={busy} onClick={onMapDocument}>
              <strong>A PDF or a syllabus</strong>
              <span>
                The tutor finds the ideas in it, and you choose which to keep.
                {!hasModel && " It needs an AI model, so you set one up first."}
              </span>
            </button>
            <button type="button" className="start-choice" disabled={busy} onClick={onOpenPack}>
              <strong>A map someone shared</strong>
              <span>A ready-made set of ideas, called a map pack. Mechanics and Statistics come with Lumen.</span>
            </button>
            <div className="start-actions">
              <button type="button" className="btn-ghost-sm" onClick={back} disabled={busy}>
                <ArrowLeft size={14} aria-hidden="true" /> Back
              </button>
            </div>
          </>
        )}

        {error && (
          <p className="start-warn" role="alert">
            {error}
          </p>
        )}
        {again && step === "cards" && (
          <div className="start-actions">
            <button type="button" className="btn-ghost-sm" onClick={onClose} disabled={busy}>
              Cancel
            </button>
          </div>
        )}
      </div>
    </div>
  );
};

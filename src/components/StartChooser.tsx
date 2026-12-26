// The first screen: three pictures, one of them plainly the main one. Anything
// more there is to decide comes after a card, one question at a time.
import React, { useState } from "react";
import { ArrowLeft } from "lucide-react";
import { BringArt, LearnArt, LookArt } from "./StartArt";

interface StartChooserProps {
  /** Starting over: there is a map to lose, and the dialog can be closed. */
  again: boolean;
  /** The map there is Maya's, not their own. */
  maya: boolean;
  /** Maya's sky: the made-up learner. */
  onLook: () => Promise<void>;
  /** An empty map, and a first lesson on this if they said something. */
  onLearn: (stuckOn: string) => Promise<void>;
  onClose: () => void;
  onBringNotes: () => Promise<void>;
  /** Opens the document reader, or Settings when there is no model to read it. */
  onMapDocument: () => void;
  onOpenPack: () => void;
  hasModel: boolean;
}

type Step = "cards" | "learn" | "bring";

export const StartChooser: React.FC<StartChooserProps> = ({ again, maya, onLook, onLearn, onClose, onBringNotes, onMapDocument, onOpenPack, hasModel }) => {
  const [step, setStep] = useState<Step>("cards");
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
          {step === "learn" ? "What are you stuck on?" : step === "bring" ? "What are you bringing?" : again ? "Start over" : "Where would you like to start?"}
        </h3>
        {again && (
          <p className="start-warn">
            {maya
              ? "This puts Maya's sky away, with anything you answered on it. Notes and saved lessons stay."
              : "This erases your map: ideas, progress, mix-ups and past answers. Your notes and saved lessons stay."}
          </p>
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
              <span>Say what you're stuck on, and the tutor starts there.</span>
            </button>
            <button type="button" className="start-card" disabled={busy} onClick={() => setStep("bring")}>
              <BringArt />
              <strong>Bring my own</strong>
              <span>Your notes or a PDF become a sky.</span>
            </button>
          </div>
        )}

        {step === "learn" && (
          <form
            className="start-ask"
            onSubmit={(e) => {
              e.preventDefault();
              if (stuckOn.trim()) void run(() => onLearn(stuckOn.trim()));
            }}
          >
            <input
              autoFocus
              value={stuckOn}
              maxLength={200}
              disabled={busy}
              onChange={(e) => setStuckOn(e.target.value)}
              placeholder="Derivatives, photosynthesis, why ice floats…"
              aria-labelledby="start-title"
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

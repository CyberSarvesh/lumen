import React, { useState } from "react";

interface StartChooserProps {
  /** Starting over: there is a map to lose, and the dialog can be closed. */
  again: boolean;
  onChoose: (kind: "blank" | "sample") => Promise<void>;
  onClose: () => void;
  onBringNotes?: () => Promise<void>;
  /** Opens the document reader, or Settings when there is no model to read it. */
  onMapDocument?: () => void;
  hasModel?: boolean;
  onOpenPack?: () => void;
}

const CHOICES = [
  {
    kind: "blank" as const,
    title: "Start from scratch",
    body: "An empty map. Tell the tutor what you want to learn, and it adds the ideas and their links as you go.",
  },
  {
    kind: "sample" as const,
    title: "Explore with a sample",
    body: "A made-up learner: 78 ideas in maths, physics, chemistry, biology and AI, with some progress, mix-ups and notes.",
  },
];

export const StartChooser: React.FC<StartChooserProps> = ({ again, onChoose, onClose, onBringNotes, onMapDocument, hasModel, onOpenPack }) => {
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

  return (
    <div className="modal-backdrop" onClick={again ? onClose : undefined}>
      <div className="modal-card" role="dialog" aria-modal="true" aria-labelledby="start-title" onClick={(e) => e.stopPropagation()}>
        <h3 id="start-title">{again ? "Start over" : "How would you like to begin?"}</h3>
        {again && (
          <p className="start-warn">
            This erases your map: ideas, progress, mix-ups and past answers. Your notes and saved lessons stay.
          </p>
        )}
        {CHOICES.map((c) => (
          <button key={c.kind} type="button" className="start-choice" disabled={busy} onClick={() => run(() => onChoose(c.kind))}>
            <strong>{c.title}</strong>
            <span>{c.body}</span>
          </button>
        ))}
        {onOpenPack && (
          <button type="button" className="start-choice" disabled={busy} onClick={onOpenPack}>
            <strong>Start from a map pack</strong>
            <span>A set of linked ideas someone made to share, such as mechanics or statistics. You choose which to keep.</span>
          </button>
        )}
        {onMapDocument && (
          <button type="button" className="start-choice" disabled={busy} onClick={onMapDocument}>
            <strong>Start from a syllabus or PDF</strong>
            <span>
              The tutor's model suggests the ideas in it and how they build on each other, and you choose which to keep.
              {!hasModel && " Needs a model: set one up first."}
            </span>
          </button>
        )}
        {onBringNotes && (
          <button type="button" className="start-choice" disabled={busy} onClick={() => run(onBringNotes)}>
            <strong>Start from your notes</strong>
            <span>Bring an Obsidian vault or a folder of Markdown notes, and build your map from them.</span>
          </button>
        )}
        {error && <p className="start-warn">{error}</p>}
        {again && (
          <button type="button" className="btn-ghost-sm" onClick={onClose} disabled={busy}>
            Cancel
          </button>
        )}
      </div>
    </div>
  );
};

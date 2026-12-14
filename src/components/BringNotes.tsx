// Bring your notes: choose a folder, look over what it would add, then add it.
// Desktop only. Nothing changes until the last button.
import React, { useEffect, useState } from "react";
import { X } from "lucide-react";
import type { ImportPlan, ImportResult, NoteStatus } from "../types/lumen";
import { api } from "../lib/tauri";
import { SUBJECTS } from "../lib/subjects";
import { canTake, counts, fillSubject, picks, startingChoices, type Choices } from "../lib/importNotes";

interface BringNotesProps {
  onClose: () => void;
  /** The map and the vault have changed. */
  onImported: () => void;
  /** Open the note about a newly added idea, to explain it back. */
  onProve: (conceptId: string) => void;
}

const STATUS: Record<NoteStatus, string> = {
  new: "New",
  on_map: "Already on your map",
  imported: "Brought in before",
  title_taken: "You have a note by this name",
};

const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;

export const BringNotes: React.FC<BringNotesProps> = ({ onClose, onImported, onProve }) => {
  const [folder, setFolder] = useState("");
  const [vaults, setVaults] = useState<{ name: string; path: string }[]>([]);
  const [plan, setPlan] = useState<ImportPlan | null>(null);
  const [choices, setChoices] = useState<Choices>({});
  const [result, setResult] = useState<ImportResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.preventDefault();
      e.stopPropagation();
      onClose();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [onClose]);

  useEffect(() => {
    api.listObsidianVaults().then(setVaults, () => setVaults([]));
  }, []);

  const attempt = async (action: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await action();
    } catch (err) {
      setError(String(err));
    } finally {
      setBusy(false);
    }
  };

  const look = (path: string) =>
    attempt(async () => {
      const found = await api.previewNotesImport(path);
      setFolder(path);
      setPlan(found);
      setChoices(startingChoices(found));
    });

  const bring = () =>
    attempt(async () => {
      if (!plan) return;
      const done = await api.importNotes(folder, picks(plan, choices));
      setResult(done);
      onImported();
    });

  const total = plan ? counts(plan, choices) : null;
  const set = (rel: string, change: Partial<Choices[string]>) =>
    setChoices((c) => ({ ...c, [rel]: { ...c[rel], ...change } }));

  return (
    <div className="modal-backdrop" onClick={busy ? undefined : onClose}>
      <div className="bring" role="dialog" aria-modal="true" aria-labelledby="bring-title" onClick={(e) => e.stopPropagation()}>
        <header className="bring-head">
          <h3 id="bring-title">Bring your notes</h3>
          <button type="button" className="rail-icon" onClick={onClose} aria-label="Close" title="Close  Esc">
            <X size={16} strokeWidth={1.6} />
          </button>
        </header>

        {!plan && (
          <div className="bring-body">
            <p>
              Point Lumen at an Obsidian vault or any folder of Markdown notes. It only reads your folder, and nothing
              is added until you say so.
            </p>
            {vaults.length > 0 && (
              <div className="bring-vaults" role="group" aria-label="Your Obsidian vaults">
                <p>Your Obsidian vaults</p>
                {vaults.map((v) => (
                  <button key={v.path} type="button" disabled={busy} onClick={() => look(v.path)}>
                    <strong>{v.name}</strong>
                    <small>{v.path}</small>
                  </button>
                ))}
              </div>
            )}
            <form
              className="bring-path"
              onSubmit={(e) => {
                e.preventDefault();
                if (folder.trim()) look(folder);
              }}
            >
              <input
                value={folder}
                onChange={(e) => setFolder(e.target.value)}
                placeholder="Paste a folder path, such as C:\Users\you\Documents\Notes"
                aria-label="Folder of notes"
                spellCheck={false}
                autoFocus
              />
              <button type="submit" className="btn-primary-sm" disabled={busy || !folder.trim()}>
                {busy ? "Reading..." : "Look inside"}
              </button>
            </form>
          </div>
        )}

        {plan && !result && (
          <>
            <div className="bring-summary">
              <p>
                {plural(plan.notes.length, "note")} in <code>{plan.folder}</code>
                {plan.too_large > 0 && `. ${plural(plan.too_large, "very large file")} left out`}
                {plan.truncated && ". There are more than this; import these first"}
              </p>
              {total && total.unplaced > 0 && (
                <label>
                  {plural(total.unplaced, "note")} without a subject: put {total.unplaced === 1 ? "it" : "them"} in
                  <select value="" onChange={(e) => setChoices((c) => fillSubject(plan, c, e.target.value))}>
                    <option value="" disabled>
                      choose
                    </option>
                    {SUBJECTS.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.label}
                      </option>
                    ))}
                  </select>
                </label>
              )}
            </div>
            <ul className="bring-list">
              {plan.notes.map((n) => {
                const choice = choices[n.rel];
                const take = canTake(n) && !!choice?.take;
                return (
                  <li key={n.rel} className={take ? "is-on" : ""}>
                    <label>
                      <input
                        type="checkbox"
                        checked={take}
                        disabled={!canTake(n)}
                        onChange={(e) => set(n.rel, { take: e.target.checked })}
                      />
                      <span>
                        <strong>{n.title}</strong>
                        <small>
                          {n.rel} · {plural(n.words, "word")}
                          {n.links > 0 && ` · ${plural(n.links, "link")}`}
                        </small>
                      </span>
                    </label>
                    {n.status !== "new" && <em>{STATUS[n.status]}</em>}
                    {canTake(n) && !n.concept_id && (
                      <select
                        value={choice?.subject ?? ""}
                        disabled={!take}
                        onChange={(e) => set(n.rel, { subject: e.target.value })}
                        aria-label={`Subject of ${n.title}`}
                      >
                        <option value="">Note only</option>
                        {SUBJECTS.map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.short}
                          </option>
                        ))}
                      </select>
                    )}
                  </li>
                );
              })}
            </ul>
          </>
        )}

        {result && (
          <div className="bring-body">
            <p className="bring-done">
              {plural(result.notes, "note")} brought in, {plural(result.ideas.length, "new idea")} and{" "}
              {plural(result.ties, "tie")} on your map.
            </p>
            {result.ideas.length > 0 && (
              <p>
                They are faint for now: writing something down isn't the same as still knowing it. Explain one from
                memory and watch it light up.
              </p>
            )}
            {result.skipped.length > 0 && <p>Left out, since you have notes by these names: {result.skipped.join(", ")}.</p>}
          </div>
        )}

        <footer className="bring-actions">
          {plan && !result && (
            <>
              <button type="button" className="btn btn-sm" disabled={busy} onClick={() => setPlan(null)}>
                Back
              </button>
              <span role={error ? "alert" : "status"} className={error ? "is-error" : ""}>
                {error ??
                  (busy && total && total.notes > 200
                    ? "A large folder can take a minute."
                    : total && `${plural(total.ideas, "new idea")} would be added.`)}
              </span>
              <button type="button" className="btn-primary-sm" disabled={busy || !total?.notes} onClick={bring}>
                {busy ? "Bringing in..." : `Bring in ${plural(total?.notes ?? 0, "note")}`}
              </button>
            </>
          )}
          {!plan && error && (
            <span role="alert" className="is-error">
              {error}
            </span>
          )}
          {result && (
            <>
              <span />
              <button type="button" className="btn btn-sm" onClick={onClose}>
                Done
              </button>
              {result.ideas.length > 0 && (
                <button type="button" className="btn-primary-sm" onClick={() => onProve(result.ideas[0])}>
                  Explain one back
                </button>
              )}
            </>
          )}
        </footer>
      </div>
    </div>
  );
};

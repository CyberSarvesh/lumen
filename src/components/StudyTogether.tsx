// Study together: save how well you know some ideas as a file for a friend, or
// open theirs and see both skies on one map. No account and no server: the two
// of you pass the files. Opening one changes nothing here. Desktop only.
import React, { useEffect, useRef, useState } from "react";
import { FileText, Users, X } from "lucide-react";
import type { FullGraphResponse, StudyFile } from "../types/lumen";
import { api } from "../lib/tauri";
import { LIT } from "../lib/graphMath";
import { masteryWord } from "../lib/light";
import { linksAmong } from "../lib/mapPacks";
import { PickFilter, PickList, usePicks } from "./IdeaPicker";
import { TwoSkies } from "./TwoSkies";

/** Your name in the files you make, so it's typed once. */
export const STUDY_NAME = "lumen.studyName";

interface StudyTogetherProps {
  graph: FullGraphResponse;
  onClose: () => void;
  onShowIdea: (id: string) => void;
}

const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;

export const StudyTogether: React.FC<StudyTogetherProps> = ({ graph, onClose, onShowIdea }) => {
  const [making, setMaking] = useState(false);
  const [name, setName] = useState(() => localStorage.getItem(STUDY_NAME) ?? "");
  const [saved, setSaved] = useState<[path: string, problems: string[]] | null>(null);
  const [friend, setFriend] = useState<StudyFile | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [over, setOver] = useState(false);
  const picker = useRef<HTMLInputElement>(null);
  const picks = usePicks(graph.concepts);
  const ticked = graph.concepts.filter((c) => picks.on.has(c.id));
  const dark = ticked.filter((c) => c.mastery < LIT).length;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.preventDefault();
      e.stopPropagation();
      if (!busy) onClose();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [onClose, busy]);

  const attempt = async (action: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await action();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };
  const take = (file: File | undefined) => file && void attempt(async () => setFriend(await api.readStudy(await file.text())));
  const save = () =>
    void attempt(async () => {
      localStorage.setItem(STUDY_NAME, name.trim());
      setSaved(await api.saveStudy(name, ticked.map((c) => c.id)));
    });
  const start = () => {
    setMaking(false);
    setSaved(null);
    setFriend(null);
    setError(null);
  };

  if (friend) return <TwoSkies graph={graph} friend={friend} onBack={start} onClose={onClose} onShowIdea={onShowIdea} />;

  return (
    <div className="modal-backdrop" onClick={busy ? undefined : onClose}>
      <div className="bring" role="dialog" aria-modal="true" aria-labelledby="study-title" onClick={(e) => e.stopPropagation()}>
        <header className="bring-head">
          <h3 id="study-title">{making ? "Make your study file" : "Study together"}</h3>
          <button type="button" className="rail-icon" onClick={onClose} disabled={busy} aria-label="Close" title="Close  Esc">
            <X size={16} strokeWidth={1.6} />
          </button>
        </header>

        {!making && (
          <div className="bring-body">
            <p>
              Swap a small file with a friend and see both your skies on one map: what you both know, and what each of you could
              teach the other. You pass the files yourselves, by message, email or USB stick. Nothing is uploaded.
            </p>
            <button type="button" className="doc-drop study-make" disabled={!graph.concepts.length} onClick={() => setMaking(true)}>
              <Users size={20} strokeWidth={1.5} aria-hidden="true" />
              <span>
                <strong>Make a file for your friend</strong>
                <small>{graph.concepts.length ? "You choose which ideas are in it" : "Your map has no ideas yet. You can open a friend's file already."}</small>
              </span>
            </button>
            <button
              type="button"
              className={`doc-drop ${over ? "is-over" : ""}`}
              disabled={busy}
              onClick={() => picker.current?.click()}
              onDragOver={(e) => {
                e.preventDefault();
                setOver(true);
              }}
              onDragLeave={() => setOver(false)}
              onDrop={(e) => {
                e.preventDefault();
                setOver(false);
                take(e.dataTransfer.files[0]);
              }}
            >
              <FileText size={20} strokeWidth={1.5} aria-hidden="true" />
              <span>
                <strong>Open your friend's file</strong>
                <small>A file ending in .study.json. It changes nothing on your map.</small>
              </span>
            </button>
            <input
              ref={picker}
              type="file"
              accept=".json"
              hidden
              onChange={(e) => {
                take(e.target.files?.[0]);
                e.target.value = "";
              }}
            />
          </div>
        )}

        {making && !saved && (
          <>
            <div className="bring-summary pack-form">
              <p>
                The file holds your name, today's date, the ideas you tick, how well you know each one, and which rest on which.
                Your answers, mix-ups and notes stay here. Tick ideas you're stuck on too: those are the ones a friend can help with.
              </p>
              <div className="pack-fields">
                <input type="text" value={name} maxLength={40} autoFocus placeholder="Your name, as your friend knows you" aria-label="Your name" onChange={(e) => setName(e.target.value)} />
              </div>
              <PickFilter picks={picks} />
            </div>
            <PickList
              picks={picks}
              busy={busy}
              about={() => null}
              side={(c) => (
                <em className="study-level">
                  {masteryWord(c.mastery)} <b>{Math.floor(c.mastery * 100 + 1e-6)}%</b>
                </em>
              )}
            />
          </>
        )}

        {saved && (
          <div className="bring-body">
            <p className="bring-done">Your study file is saved.</p>
            <p>
              <code>{saved[0]}</code>
            </p>
            {saved[1].length > 0 && (
              <div className="pack-problems">
                Not everything fitted in the file:
                <ul>
                  {saved[1].map((p, n) => (
                    <li key={n}>{p}</li>
                  ))}
                </ul>
              </div>
            )}
            <p>Send it to your friend and ask for theirs. Anyone who has the file can read it. Your levels change as you learn, so make a new one next time.</p>
          </div>
        )}

        {(making || error) && (
          <footer className="bring-actions">
            {making && !saved && (
              <button type="button" className="btn btn-sm" disabled={busy} onClick={start}>
                Back
              </button>
            )}
            <span role={error ? "alert" : "status"} className={error ? "is-error" : ""}>
              {error ??
                (saved
                  ? ""
                  : !ticked.length
                    ? "Tick the ideas to put in it."
                    : `${plural(ticked.length, "idea")} and ${plural(linksAmong({ ...graph, edges: graph.edges.filter((e) => e.edge_type === "PREREQUISITE_OF") }, picks.on), "link")}.${
                        !name.trim() ? " It still needs your name." : dark ? "" : " All of them are lit, so there is nothing to help you with yet."
                      }`)}
            </span>
            {making && !saved && (
              <button type="button" className="btn-primary-sm" disabled={busy || !ticked.length || !name.trim()} onClick={save}>
                {busy ? "Saving..." : "Save the file"}
              </button>
            )}
            {saved && (
              <>
                <button type="button" className="btn btn-sm" onClick={() => api.openPacksFolder().catch((e) => setError(String(e)))}>
                  Show in folder
                </button>
                <button type="button" className="btn-primary-sm" onClick={start}>
                  Open a friend's file
                </button>
              </>
            )}
          </footer>
        )}
      </div>
    </div>
  );
};

// A syllabus, chapter or paper turned into ideas on the map. The file is read
// here, the chosen pages go to the model, and nothing is added until the
// learner has looked over what it suggests. Desktop only.
import React, { useEffect, useMemo, useRef, useState } from "react";
import { FileText, X } from "lucide-react";
import type { DocumentReader, MapProposal } from "../types/lumen";
import { api } from "../lib/tauri";
import { SUBJECTS } from "../lib/subjects";
import { DOCUMENT_TYPES, excerpt, readDocument, type ReadDocument } from "../lib/readDocument";
import { keptIdeas, linkCount } from "../lib/proposal";

interface MapDocumentProps {
  /** It will start a new map, replacing whatever is there. */
  fresh: boolean;
  /** Make the new map, just before the first ideas go on it. */
  onFresh: () => Promise<void>;
  onClose: () => void;
  onAdded: () => void;
  onShowMap: () => void;
}

const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;

export const MapDocument: React.FC<MapDocumentProps> = ({ fresh, onFresh, onClose, onAdded, onShowMap }) => {
  const [reader, setReader] = useState<DocumentReader | null>(null);
  const [doc, setDoc] = useState<ReadDocument | null>(null);
  const [from, setFrom] = useState(1);
  const [to, setTo] = useState(1);
  const [proposal, setProposal] = useState<MapProposal | null>(null);
  const [off, setOff] = useState<ReadonlySet<string>>(new Set());
  const [subjects, setSubjects] = useState<Record<string, string>>({});
  const [added, setAdded] = useState<{ ideas: string[]; links: number } | null>(null);
  const [busy, setBusy] = useState<"reading" | "thinking" | "adding" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [over, setOver] = useState(false);
  const picker = useRef<HTMLInputElement>(null);
  const open = useRef(true);
  const madeFresh = useRef(false);

  useEffect(() => {
    api.documentReader().then(setReader, (e) => setError(String(e)));
    open.current = true;
    return () => void (open.current = false);
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.preventDefault();
      e.stopPropagation();
      if (busy !== "adding") onClose();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [onClose, busy]);

  const attempt = async (what: NonNullable<typeof busy>, action: () => Promise<void>) => {
    setBusy(what);
    setError(null);
    try {
      await action();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(null);
    }
  };

  const take = (file: File | undefined) =>
    file &&
    void attempt("reading", async () => {
      const read = await readDocument(file);
      setDoc(read);
      setFrom(1);
      setTo(read.pages.length);
    });

  const part = useMemo(() => (doc && reader ? excerpt(doc.pages, from, to, reader.room) : null), [doc, reader, from, to]);

  const propose = () =>
    attempt("thinking", async () => {
      if (!doc || !part) return;
      const found = await api.proposeMap(doc.title, part.text, fresh);
      // Closed while the model was thinking: nothing to show it in.
      if (!open.current) return;
      setProposal(found);
      setOff(new Set());
      setSubjects({});
    });

  const kept = proposal ? keptIdeas(proposal.ideas, off, subjects) : [];
  const unplaced = kept.filter((i) => !i.subject).length;

  const add = () =>
    attempt("adding", async () => {
      if (fresh && !madeFresh.current) {
        await onFresh();
        // If adding fails now, trying again must not start over again.
        madeFresh.current = true;
      }
      setAdded(await api.addProposedIdeas(kept));
      onAdded();
    });

  const pages = doc?.pages.length ?? 0;
  const pageField = (value: number, change: (n: number) => void, low: number, high: number, label: string) => (
    <input
      type="number"
      min={low}
      max={high}
      value={value}
      aria-label={label}
      onChange={(e) => change(Math.min(high, Math.max(low, Math.round(e.target.valueAsNumber) || low)))}
    />
  );

  return (
    <div className="modal-backdrop" onClick={busy ? undefined : onClose}>
      <div className="bring" role="dialog" aria-modal="true" aria-labelledby="doc-title" onClick={(e) => e.stopPropagation()}>
        <header className="bring-head">
          <h3 id="doc-title">Map a syllabus or PDF</h3>
          <button type="button" className="rail-icon" onClick={onClose} disabled={busy === "adding"} aria-label="Close" title="Close  Esc">
            <X size={16} strokeWidth={1.6} />
          </button>
        </header>

        {!proposal && (
          <div className="bring-body">
            {!doc && (
              <p>
                Choose a syllabus, a chapter or a paper. The tutor's model suggests the ideas in it and what each one
                rests on, and you choose which to add.
              </p>
            )}
            <button
              type="button"
              className={`doc-drop ${over ? "is-over" : ""}`}
              disabled={!!busy}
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
                <strong>{doc ? doc.title : busy === "reading" ? "Reading..." : "Choose a file"}</strong>
                <small>{doc ? `${plural(pages, "page")}. Choose a different file` : "PDF, text or Markdown"}</small>
              </span>
            </button>
            <input
              ref={picker}
              type="file"
              accept={DOCUMENT_TYPES}
              hidden
              onChange={(e) => {
                take(e.target.files?.[0]);
                e.target.value = "";
              }}
            />
            {doc && pages > 1 && (
              <div className="doc-pages">
                <span>Use pages</span>
                {pageField(from, (n) => (setFrom(n), setTo((t) => Math.max(t, n))), 1, pages, "First page")}
                <span>to</span>
                {pageField(to, setTo, from, pages, "Last page")}
              </div>
            )}
            {doc && part && reader && (
              <p>
                {part.to < to || part.cut
                  ? `Only ${part.cut ? `the start of page ${part.to}` : `pages ${from} to ${part.to}`} will fit in one go. For a whole book, start with its contents pages. `
                  : ""}
                {reader.local
                  ? `The text goes to ${reader.model} on this computer.`
                  : `The text of ${pages > 1 ? "these pages" : "this file"} is sent to ${reader.provider} (${reader.model}). The file itself stays here.`}
              </p>
            )}
          </div>
        )}

        {proposal && !added && (
          <>
            <div className="bring-summary">
              <p>
                {plural(proposal.ideas.length, "idea")} in <strong>{doc?.title}</strong>, foundations first. {proposal.ideas.every((i) => i.on_map) ? "All of them are on your map already." : "Untick any you don't want."}
                {proposal.cut && " The model stopped early, so some may be missing."}
              </p>
            </div>
            <ul className="bring-list">
              {proposal.ideas.map((i) => {
                const take = !i.on_map && !off.has(i.name);
                return (
                  <li key={i.name} className={take ? "is-on" : ""}>
                    <label>
                      <input
                        type="checkbox"
                        checked={take}
                        disabled={!!i.on_map || !!busy}
                        onChange={() =>
                          setOff((s) => {
                            const next = new Set(s);
                            if (!next.delete(i.name)) next.add(i.name);
                            return next;
                          })
                        }
                      />
                      <span>
                        <strong>{i.name}</strong>
                        <small className="doc-about">{i.about}</small>
                        {i.rests_on.length > 0 && <small className="doc-about">Rests on {i.rests_on.join(", ")}</small>}
                      </span>
                    </label>
                    {i.on_map ? (
                      <em>Already on your map</em>
                    ) : (
                      <select
                        value={subjects[i.name] ?? i.subject}
                        disabled={!take || !!busy}
                        onChange={(e) => setSubjects((s) => ({ ...s, [i.name]: e.target.value }))}
                        aria-label={`Subject of ${i.name}`}
                      >
                        <option value="" disabled>
                          Choose
                        </option>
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

        {added && (
          <div className="bring-body">
            <p className="bring-done">
              {plural(added.ideas.length, "new idea")} and {plural(added.links, "link")} on your map.
            </p>
            <p>They start dark. Each one lights up as you explain it and answer questions about it.</p>
          </div>
        )}

        <footer className="bring-actions">
          {proposal && !added && (
            <button type="button" className="btn btn-sm" disabled={!!busy} onClick={() => setProposal(null)}>
              Back
            </button>
          )}
          <span role={error ? "alert" : "status"} className={error ? "is-error" : ""}>
            {error ??
              (busy === "thinking"
                ? `${reader?.model ?? "The model"} is reading. This can take a minute${reader?.local ? " or several" : ""}.`
                : proposal && !added
                  ? kept.length === 0
                    ? "Nothing would be added."
                    : unplaced > 0
                    ? `${plural(unplaced, "idea")} still ${unplaced === 1 ? "needs" : "need"} a subject.`
                    : `${plural(kept.length, "idea")} and ${plural(linkCount(kept, proposal.ideas), "link")} would be added.${fresh ? " This starts a new map." : ""}`
                  : "")}
          </span>
          {!proposal && doc && (
            <button type="button" className="btn-primary-sm" disabled={!!busy || !part?.text.trim()} onClick={propose}>
              {busy === "thinking" ? "Reading..." : "Suggest a map"}
            </button>
          )}
          {proposal && !added && (
            <button type="button" className="btn-primary-sm" disabled={!!busy || kept.length === 0 || unplaced > 0} onClick={add}>
              {busy === "adding" ? "Adding..." : kept.length ? `Add ${plural(kept.length, "idea")}` : "Add"}
            </button>
          )}
          {added && (
            <button type="button" className="btn-primary-sm" onClick={onShowMap}>
              Show my map
            </button>
          )}
        </footer>
      </div>
    </div>
  );
};

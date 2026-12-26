// Part of your map saved as a file to give to someone. What goes in it is all
// on this screen: names, descriptions and links, nothing about how you did.
// Desktop only.
import React, { useEffect, useMemo, useState } from "react";
import { ArrowUpRight, X } from "lucide-react";
import type { FullGraphResponse } from "../types/lumen";
import { api } from "../lib/tauri";
import { subjectShort } from "../lib/subjects";
import { linksAmong, missingFoundations } from "../lib/mapPacks";
import { PACKS_PAGE } from "./OpenPack";
import { PickFilter, PickList, usePicks } from "./IdeaPicker";

interface MakePackProps {
  graph: FullGraphResponse;
  onClose: () => void;
}

/** Characters a description can have in a pack: ABOUT in graph/map_pack.rs. */
const MOST = 300;

const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;

export const MakePack: React.FC<MakePackProps> = ({ graph, onClose }) => {
  const [title, setTitle] = useState("");
  const [by, setBy] = useState("");
  const [about, setAbout] = useState("");
  const picks = usePicks(graph.concepts);
  const { on } = picks;
  const [words, setWords] = useState<Record<string, string>>({});
  const [saved, setSaved] = useState<[path: string, problems: string[]] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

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

  const under = useMemo(() => missingFoundations(graph.edges, on), [graph.edges, on]);

  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      const ideas = graph.concepts.filter((c) => on.has(c.id)).map((c) => ({ id: c.id, about: words[c.id] ?? c.description }));
      setSaved(await api.saveMapPack(title, by, about, ideas));
    } catch (err) {
      setError(String(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="modal-backdrop" onClick={busy ? undefined : onClose}>
      <div className="bring" role="dialog" aria-modal="true" aria-labelledby="make-title" onClick={(e) => e.stopPropagation()}>
        <header className="bring-head">
          <h3 id="make-title">Make a map pack</h3>
          <button type="button" className="rail-icon" onClick={onClose} disabled={busy} aria-label="Close" title="Close  Esc">
            <X size={16} strokeWidth={1.6} />
          </button>
        </header>

        {!saved && (
          <>
            <div className="bring-summary pack-form">
              <p>
                The file holds the ideas you tick, what each one says, and the links between them. Your scores, answers, mix-ups
                and notes stay here. An idea made from a note may begin with a line of that note, so read it over.
              </p>
              <div className="pack-fields">
                <input type="text" value={title} maxLength={80} autoFocus placeholder="Title, such as A-level Mechanics" aria-label="Title" onChange={(e) => setTitle(e.target.value)} />
                <input type="text" value={by} maxLength={80} placeholder="Made by (optional, public)" aria-label="Made by" onChange={(e) => setBy(e.target.value)} />
              </div>
              <input type="text" value={about} maxLength={600} placeholder="Who it is for and what it covers" aria-label="What it covers" onChange={(e) => setAbout(e.target.value)} />
              <PickFilter picks={picks} />
            </div>
            <PickList
              picks={picks}
              busy={busy}
              about={(c, ticked) => !ticked && <small className="doc-about">{c.description}</small>}
              extra={(c, ticked) =>
                ticked && (
                  <>
                    <textarea
                      rows={2}
                      maxLength={MOST}
                      value={words[c.id] ?? c.description}
                      disabled={busy}
                      aria-label={`What the pack says about ${c.name}`}
                      onChange={(e) => setWords((w) => ({ ...w, [c.id]: e.target.value }))}
                    />
                    {[...(words[c.id] ?? c.description)].length > MOST && (
                      <small className="pack-long">Too long: a pack keeps the first {MOST} characters.</small>
                    )}
                  </>
                )
              }
              side={(c) => <em>{subjectShort(c.subject)}</em>}
            />
          </>
        )}

        {saved && (
          <div className="bring-body">
            <p className="bring-done">{title.trim()} is saved.</p>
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
            <p>
              Send the file to anyone who has Lumen. To offer it to everyone, share it on GitHub: packs accepted there come with
              the next version of the app.
            </p>
          </div>
        )}

        <footer className="bring-actions">
          <span role={error ? "alert" : "status"} className={error ? "is-error" : ""}>
            {error ??
              (saved
                ? ""
                : on.size === 0
                  ? "Tick the ideas to put in it."
                  : `${plural(on.size, "idea")} and ${plural(linksAmong(graph, on), "link")}.${title.trim() ? "" : " It still needs a title."}`)}
          </span>
          {!saved && under.length > 0 && (
            <button type="button" className="btn btn-sm" disabled={busy} title="Without them, those links are left out of the file" onClick={() => {
              picks.toggle(under, true);
              // They are going in the file, so show them.
              picks.showTicked();
            }}>
              Add {plural(under.length, "idea")} these rest on
            </button>
          )}
          {!saved && (
            <button type="button" className="btn-primary-sm" disabled={busy || !on.size || !title.trim()} onClick={() => void save()}>
              {busy ? "Saving..." : "Save the file"}
            </button>
          )}
          {saved && (
            <>
              <button type="button" className="btn btn-sm" onClick={() => void api.openExternal(PACKS_PAGE)}>
                Share it on GitHub <ArrowUpRight size={13} />
              </button>
              <button type="button" className="btn-primary-sm" onClick={() => api.openPacksFolder().catch((e) => setError(String(e)))}>
                Show in folder
              </button>
            </>
          )}
        </footer>
      </div>
    </div>
  );
};

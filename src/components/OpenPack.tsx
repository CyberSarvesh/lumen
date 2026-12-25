// A map pack someone made, looked over and then added to the map. No model is
// involved, so it works without a key. Desktop only.
import React, { useEffect, useRef, useState } from "react";
import { ArrowUpRight, FileText, X } from "lucide-react";
import type { MapPack } from "../types/lumen";
import { api } from "../lib/tauri";
import { SUBJECTS, subjectShort } from "../lib/subjects";
import { keptFromPack, packLinks, sharedPacks } from "../lib/mapPacks";

const SHARED = sharedPacks(import.meta.glob("../../map-packs/*.lumen.json", { query: "?raw", import: "default", eager: true }));
export const PACKS_PAGE = "https://github.com/CyberSarvesh/lumen/tree/main/map-packs";

interface OpenPackProps {
  /** It will start a new map, replacing whatever is there. */
  fresh: boolean;
  /** Make the new map, just before the first ideas go on it. */
  onFresh: () => Promise<void>;
  onClose: () => void;
  onAdded: () => void;
  onShowMap: () => void;
}

const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;

export const OpenPack: React.FC<OpenPackProps> = ({ fresh, onFresh, onClose, onAdded, onShowMap }) => {
  const [pack, setPack] = useState<MapPack | null>(null);
  const [off, setOff] = useState<ReadonlySet<string>>(new Set());
  const [subjects, setSubjects] = useState<Record<string, string>>({});
  const [added, setAdded] = useState<{ ideas: string[]; links: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [over, setOver] = useState(false);
  const picker = useRef<HTMLInputElement>(null);
  const madeFresh = useRef(false);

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

  const look = (text: () => string | Promise<string>) =>
    void attempt(async () => {
      setPack(await api.readMapPack(await text(), fresh && !madeFresh.current));
      setOff(new Set());
      setSubjects({});
    });
  const take = (file: File | undefined) => file && look(() => file.text());

  const kept = pack ? keptFromPack(pack.ideas, off, subjects) : [];
  const news = kept.filter((i) => !i.on_map);
  const unplaced = news.filter((i) => !i.subject);
  const homeless = pack?.ideas.filter((i) => !i.on_map && !i.subject) ?? [];
  const known = pack ? pack.ideas.filter((i) => i.on_map).length : 0;

  const add = () =>
    void attempt(async () => {
      if (!pack) return;
      if (fresh && !madeFresh.current) {
        await onFresh();
        // If adding fails now, trying again must not start over again.
        madeFresh.current = true;
      }
      setAdded(await api.addMapPack(pack.title, kept));
      onAdded();
    });

  const subjectOptions = SUBJECTS.map((s) => (
    <option key={s.id} value={s.id}>
      {s.short}
    </option>
  ));

  return (
    <div className="modal-backdrop" onClick={busy ? undefined : onClose}>
      <div className="bring" role="dialog" aria-modal="true" aria-labelledby="pack-title" onClick={(e) => e.stopPropagation()}>
        <header className="bring-head">
          <h3 id="pack-title">{pack ? pack.title : "Add a map pack"}</h3>
          <button type="button" className="rail-icon" onClick={onClose} disabled={busy} aria-label="Close" title="Close  Esc">
            <X size={16} strokeWidth={1.6} />
          </button>
        </header>

        {!pack && (
          <div className="bring-body">
            <p>A map pack is a set of linked ideas someone made to share. You look it over first, and its ideas start dark on your map.</p>
            {SHARED.length > 0 && (
              <div className="bring-vaults">
                {SHARED.map((p) => (
                  <button key={p.file} type="button" disabled={busy} onClick={() => look(() => p.text)}>
                    <strong>{p.title}</strong>
                    <small>{p.about}</small>
                    <small>
                      {plural(p.count, "idea")}
                      {p.by && `, by ${p.by}`}
                    </small>
                  </button>
                ))}
              </div>
            )}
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
                <strong>Open a pack someone sent you</strong>
                <small>A file ending in .lumen.json</small>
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

        {pack && !added && (
          <>
            <div className="bring-summary">
              {pack.about && <p>{pack.about}</p>}
              <p>
                {plural(pack.ideas.length, "idea")}
                {pack.by && `, by ${pack.by}`}.{" "}
                {known === pack.ideas.length
                  ? "All of them are on your map already."
                  : `Untick any you don't want.${known ? ` ${known} already on your map ${known === 1 ? "stays as it is" : "stay as they are"}.` : ""}`}
              </p>
              {homeless.length > 1 && (
                <label>
                  Put the {homeless.length} without a subject in
                  <select
                    value=""
                    disabled={busy}
                    onChange={(e) => setSubjects((s) => ({ ...s, ...Object.fromEntries(homeless.map((i) => [i.name, e.target.value])) }))}
                  >
                    <option value="" disabled>
                      Choose
                    </option>
                    {subjectOptions}
                  </select>
                </label>
              )}
              {pack.problems.length > 0 && (
                <details className="pack-problems">
                  <summary>{plural(pack.problems.length, "thing")} in this file didn't make sense</summary>
                  <ul>
                    {pack.problems.map((p, n) => (
                      <li key={n}>{p}</li>
                    ))}
                  </ul>
                </details>
              )}
            </div>
            <ul className="bring-list">
              {pack.ideas.map((i) => {
                const on = !i.on_map && !off.has(i.name);
                return (
                  <li key={i.name} className={on ? "is-on" : ""}>
                    <label>
                      <input
                        type="checkbox"
                        checked={on}
                        disabled={!!i.on_map || busy}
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
                        {!!i.rests_on?.length && <small className="doc-about">Rests on {i.rests_on.join(", ")}</small>}
                      </span>
                    </label>
                    {i.on_map ? (
                      <em>Already on your map</em>
                    ) : i.subject ? (
                      <em>{subjectShort(i.subject)}</em>
                    ) : (
                      <select
                        value={subjects[i.name] ?? ""}
                        disabled={!on || busy}
                        onChange={(e) => setSubjects((s) => ({ ...s, [i.name]: e.target.value }))}
                        aria-label={`Subject of ${i.name}`}
                      >
                        <option value="" disabled>
                          Choose
                        </option>
                        {subjectOptions}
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
            <p>
              They start dark. Each one lights up as you explain it and answer questions about it. You can take the pack off again
              in Settings, under Your data.
            </p>
          </div>
        )}

        <footer className="bring-actions">
          {pack && !added && (
            <button type="button" className="btn btn-sm" disabled={busy} onClick={() => (setPack(null), setError(null))}>
              Back
            </button>
          )}
          <span role={error ? "alert" : "status"} className={error ? "is-error" : ""}>
            {error ??
              (pack && !added
                ? news.length === 0
                  ? "Nothing would be added."
                  : unplaced.length > 0
                    ? `${plural(unplaced.length, "idea")} still ${unplaced.length === 1 ? "needs" : "need"} a subject.`
                    : `${plural(news.length, "idea")} and ${plural(packLinks(kept, pack.ideas), "link")} would be added.${fresh ? " This starts a new map." : ""}`
                : "")}
          </span>
          {!pack && (
            <button type="button" className="btn btn-sm" onClick={() => void api.openExternal(PACKS_PAGE)}>
              Find more on GitHub <ArrowUpRight size={13} />
            </button>
          )}
          {pack && !added && (
            <button type="button" className="btn-primary-sm" disabled={busy || news.length === 0 || unplaced.length > 0} onClick={add}>
              {busy ? "Adding..." : news.length ? `Add ${plural(news.length, "idea")}` : "Add"}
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

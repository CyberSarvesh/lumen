// Ticking ideas on your map to put in a file: search, one subject at a time,
// and the list. Used by map packs and study files.
import React, { useMemo, useState } from "react";
import type { ConceptNode } from "../types/lumen";
import { SUBJECTS } from "../lib/subjects";

/** Among the subjects to show: only what is going in the file. */
const TICKED = "ticked";

export function usePicks(concepts: ConceptNode[]) {
  const [on, setOn] = useState<ReadonlySet<string>>(new Set());
  const [subject, setSubject] = useState("");
  const [search, setSearch] = useState("");
  const shown = useMemo(() => {
    const q = search.trim().toLowerCase();
    return concepts.filter((c) => (!subject || (subject === TICKED ? on.has(c.id) : c.subject === subject)) && (!q || c.name.toLowerCase().includes(q)));
  }, [concepts, subject, search, on]);
  const toggle = (ids: string[], want: boolean) =>
    setOn((s) => {
      const next = new Set(s);
      for (const id of ids) want ? next.add(id) : next.delete(id);
      return next;
    });
  const showTicked = () => {
    setSearch("");
    setSubject(TICKED);
  };
  return { concepts, on, shown, toggle, subject, setSubject, search, setSearch, showTicked };
}
export type Picks = ReturnType<typeof usePicks>;

export const PickFilter: React.FC<{ picks: Picks }> = ({ picks }) => {
  const { concepts, on, shown, toggle } = picks;
  const allShown = shown.length > 0 && shown.every((c) => on.has(c.id));
  return (
    <div className="pack-filter">
      <input type="text" value={picks.search} placeholder="Find an idea" aria-label="Find an idea" onChange={(e) => picks.setSearch(e.target.value)} />
      <select value={picks.subject} aria-label="Subject" onChange={(e) => picks.setSubject(e.target.value)}>
        <option value="">All subjects</option>
        <option value={TICKED}>Ticked ideas</option>
        {SUBJECTS.filter((s) => concepts.some((c) => c.subject === s.id)).map((s) => (
          <option key={s.id} value={s.id}>
            {s.short}
          </option>
        ))}
      </select>
      <button type="button" className="btn btn-sm" disabled={!shown.length} onClick={() => toggle(shown.map((c) => c.id), !allShown)}>
        {allShown ? "Untick these" : `Tick these ${shown.length}`}
      </button>
    </div>
  );
};

interface PickListProps {
  picks: Picks;
  busy: boolean;
  /** Under the name. */
  about: (c: ConceptNode, ticked: boolean) => React.ReactNode;
  /** Below the tick and name, for a field that must not sit in its label. */
  extra?: (c: ConceptNode, ticked: boolean) => React.ReactNode;
  /** At the end of the row. */
  side: (c: ConceptNode) => React.ReactNode;
}

export const PickList: React.FC<PickListProps> = ({ picks, busy, about, extra, side }) => (
  <ul className="bring-list">
    {picks.shown.map((c) => {
      const ticked = picks.on.has(c.id);
      return (
        <li key={c.id} className={ticked ? "is-on" : ""}>
          <div className="pack-idea">
            <label>
              <input type="checkbox" checked={ticked} disabled={busy} onChange={() => picks.toggle([c.id], !ticked)} />
              <span>
                <strong>{c.name}</strong>
                {about(c, ticked)}
              </span>
            </label>
            {extra?.(c, ticked)}
          </div>
          {side(c)}
        </li>
      );
    })}
  </ul>
);

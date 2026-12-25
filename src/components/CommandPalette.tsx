import React, { useEffect, useMemo, useRef, useState } from "react";
import { FileText, Search } from "lucide-react";
import type { ConceptNode, VaultNote } from "../types/lumen";
import { masteryColor, masteryWord } from "../lib/light";
import { rankPalette, type PaletteRow } from "../lib/palette";
import { subjectLabel } from "../lib/subjects";

export interface PaletteAction {
  id: string;
  label: string;
  hint?: string;
  /** The heading it is listed under. */
  group: string;
  icon: React.ReactNode;
  quiet?: boolean;
  run: () => void;
}

interface CommandPaletteProps {
  concepts: ConceptNode[];
  /** Vault notes, found by title or by what they say. */
  notes: VaultNote[];
  actions: PaletteAction[];
  onPickConcept: (id: string) => void;
  onPickNote: (path: string) => void;
  onClose: () => void;
}

const groupOf = (r: PaletteRow<PaletteAction>, searching: boolean) =>
  r.kind === "action" ? r.a.group : searching ? "Ideas and notes" : r.kind === "concept" ? "Ideas" : "Recent notes";

/** Ctrl+K: find any idea on your map or note in your vault, or jump somewhere, without reaching for the mouse. */
export const CommandPalette: React.FC<CommandPaletteProps> = ({
  concepts,
  notes,
  actions,
  onPickConcept,
  onPickNote,
  onClose,
}) => {
  const [q, setQ] = useState("");
  const [cursor, setCursor] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLUListElement>(null);

  useEffect(() => inputRef.current?.focus(), []);

  const rows = useMemo(() => rankPalette(q, concepts, notes, actions), [q, concepts, notes, actions]);

  useEffect(() => setCursor(0), [q]);
  useEffect(() => {
    listRef.current?.querySelector<HTMLElement>(`[data-row="${cursor}"]`)?.scrollIntoView({ block: "nearest" });
  }, [cursor]);

  const choose = (i: number) => {
    const r = rows[i];
    if (!r) return;
    onClose();
    if (r.kind === "action") r.a.run();
    else if (r.kind === "note") onPickNote(r.n.path);
    else onPickConcept(r.c.id);
  };

  return (
    <div className="palette-backdrop" onMouseDown={onClose}>
      <div
        className="palette"
        role="dialog"
        aria-modal="true"
        aria-label="Find an idea or a note"
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div className="palette-field">
          <Search size={17} strokeWidth={1.6} aria-hidden="true" />
          <input
            ref={inputRef}
            value={q}
            placeholder="Find an idea or a note, or go somewhere"
            aria-label="Find an idea or a note"
            aria-activedescendant={rows[cursor] ? `pal-${cursor}` : undefined}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "ArrowDown") {
                e.preventDefault();
                setCursor((c) => Math.min(rows.length - 1, c + 1));
              } else if (e.key === "ArrowUp") {
                e.preventDefault();
                setCursor((c) => Math.max(0, c - 1));
              } else if (e.key === "Enter") {
                e.preventDefault();
                choose(cursor);
              } else if (e.key === "Escape") {
                onClose();
              }
            }}
          />
          <kbd>Esc</kbd>
        </div>
        <ul className="palette-list" role="listbox" ref={listRef}>
          {rows.length === 0 && <li className="palette-empty">Nothing on your map or in your vault is called that yet.</li>}
          {rows.map((r, i) => {
            const group = groupOf(r, q.trim() !== "");
            const first = i === 0 || group !== groupOf(rows[i - 1], q.trim() !== "");
            return (
              <React.Fragment key={r.kind === "action" ? `a-${r.a.id}` : r.kind === "note" ? `n-${r.n.path}` : `c-${r.c.id}`}>
                {first && (
                  <li className="palette-group" role="presentation">
                    {group}
                  </li>
                )}
                <li
                  id={`pal-${i}`}
                  data-row={i}
                  role="option"
                  aria-selected={i === cursor}
                  className={`palette-row is-${r.kind} ${i === cursor ? "is-cursor" : ""}`}
                  onMouseMove={() => setCursor(i)}
                  onClick={() => choose(i)}
                >
                  {r.kind === "note" ? (
                    <>
                      <span className="palette-icon">
                        <FileText size={16} strokeWidth={1.6} aria-hidden="true" />
                      </span>
                      <span className="palette-name">
                        {r.n.title}
                        {r.snippet && <span className="palette-snippet">{r.snippet}</span>}
                      </span>
                    </>
                  ) : r.kind === "concept" ? (
                    <>
                      <span
                        className="palette-dot"
                        style={{ ["--c" as string]: masteryColor(r.c.mastery) }}
                        aria-hidden="true"
                      />
                      <span className="palette-name">{r.c.name}</span>
                      <span className="palette-meta">
                        {subjectLabel(r.c.subject)}, {masteryWord(r.c.mastery)}
                      </span>
                    </>
                  ) : (
                    <>
                      <span className="palette-icon" aria-hidden="true">
                        {r.a.icon}
                      </span>
                      <span className="palette-name">{r.a.label}</span>
                      {r.a.hint && <kbd className="palette-meta">{r.a.hint}</kbd>}
                    </>
                  )}
                </li>
              </React.Fragment>
            );
          })}
        </ul>
      </div>
    </div>
  );
};

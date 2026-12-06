import React, { useState } from "react";
import type { NotebookPage } from "../types/lumen";
import { RichMarkdown } from "../lib/markdown";

interface NotesViewProps {
  notes: NotebookPage[];
  onRefresh: () => void;
  desktop: boolean;
}

/** Saved session pages: a shelf on the left, the page on the right. */
export const NotesView: React.FC<NotesViewProps> = ({ notes, onRefresh, desktop }) => {
  const [selected, setSelected] = useState<string>(notes[0]?.filename ?? "");
  const active = notes.find((n) => n.filename === selected) ?? notes[0] ?? null;

  return (
    <div className="notes">
      <nav className="notes-shelf" aria-label="Saved lessons">
        <div className="notes-shelf-head">
          <h1>Notes</h1>
          {desktop && (
            <button type="button" className="btn btn-quiet" onClick={onRefresh}>
              Refresh
            </button>
          )}
        </div>
        {notes.length === 0 && (
          <p className="rail-note">
            When a lesson ends, Lumen writes it up here as a page you can come back to. Ask it to
            summarize the session when you're done.
          </p>
        )}
        <ul>
          {notes.map((n) => (
            <li key={n.filename}>
              <button
                type="button"
                className={`note-link ${active?.filename === n.filename ? "is-on" : ""}`}
                aria-current={active?.filename === n.filename ? "page" : undefined}
                onClick={() => setSelected(n.filename)}
              >
                <span className="note-link-title">{n.title}</span>
                {n.updated_at && (
                  <time className="note-link-date" dateTime={n.updated_at}>
                    {new Date(n.updated_at).toLocaleDateString([], { day: "numeric", month: "long" })}
                  </time>
                )}
              </button>
            </li>
          ))}
        </ul>
      </nav>

      <article className="note-page">
        {active ? (
          <RichMarkdown content={active.content} className="prose" />
        ) : (
          <p className="note-empty">Nothing saved yet.</p>
        )}
      </article>
    </div>
  );
};

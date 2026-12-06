import React, { useState } from "react";
import type { NotebookPage } from "../types/lumen";
import { RichMarkdown } from "../lib/markdown";

interface NotesViewProps {
  notes: NotebookPage[];
  onRefresh: () => void;
}

export const NotesView: React.FC<NotesViewProps> = ({ notes, onRefresh }) => {
  const [selected, setSelected] = useState<string>(notes[0]?.filename ?? "");
  const active = notes.find((n) => n.filename === selected) ?? notes[0] ?? null;

  return (
    <div className="notes-view">
      <div className="notes-list">
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 4 }}>
          <h4 style={{ margin: 0, fontSize: 11, textTransform: "uppercase", letterSpacing: "0.08em", color: "var(--text-muted)" }}>
            Session Notes ({notes.length})
          </h4>
          <button type="button" className="btn-ghost-sm" onClick={onRefresh}>
            Refresh
          </button>
        </div>

        {notes.map((n) => (
          <button
            key={n.filename}
            type="button"
            className={`sidebar-item ${active?.filename === n.filename ? "active" : ""}`}
            style={{ flexDirection: "column", alignItems: "flex-start", gap: 2 }}
            onClick={() => setSelected(n.filename)}
          >
            <span style={{ fontWeight: 500 }}>{n.title}</span>
            <span className="mono" style={{ fontSize: 10, color: "var(--text-muted)" }}>
              {n.filename}
            </span>
          </button>
        ))}
      </div>

      <div className="note-preview">
        {active ? (
          <div style={{ maxWidth: 740, margin: "0 auto" }}>
            <RichMarkdown content={active.content} />
          </div>
        ) : (
          <p style={{ color: "var(--text-muted)" }}>
            No session summaries yet. Ask Lumen to &ldquo;Summarize this session&rdquo; when finishing a lesson.
          </p>
        )}
      </div>
    </div>
  );
};

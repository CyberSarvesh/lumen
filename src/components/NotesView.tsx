import React, { useMemo, useState } from "react";
import type { ConceptNode, NotebookPage } from "../types/lumen";
import { RichMarkdown } from "../lib/markdown";
import { masteryColor } from "../lib/light";

interface NotesViewProps {
  notes: NotebookPage[];
  onRefresh: () => void;
  desktop: boolean;
  concepts: ConceptNode[];
  onOpenConcept: (id: string) => void;
}

interface ParsedNote {
  number: string | null;
  title: string;
  date: string | null;
  conceptIds: string[];
  body: string;
}

/**
 * Session pages are written by the tutor as markdown with a heading and a few
 * "- **Key:** value" lines. Lift those into a real header instead of printing
 * them as bullets.
 */
function parseNote(page: NotebookPage): ParsedNote {
  const lines = page.content.split(/\r?\n/);
  let i = 0;
  while (i < lines.length && !lines[i].trim()) i++;
  let heading = page.title;
  if (lines[i]?.startsWith("# ")) {
    heading = lines[i].slice(2).trim();
    i++;
  }
  const meta: Record<string, string> = {};
  while (i < lines.length) {
    const l = lines[i].trim();
    const m = l.match(/^[-*]\s+\*\*(.+?):?\*\*:?\s*(.*)$/);
    if (m) {
      meta[m[1].replace(/:$/, "").toLowerCase()] = m[2];
      i++;
    } else if (!l) {
      i++;
    } else break;
  }
  const nm = heading.match(/^Session\s+0*(\d+)\s*[—–-]\s*(.+)$/i);
  const ids = (meta["concepts covered"] ?? meta["concepts"] ?? "")
    .split(",")
    .map((s) => s.replace(/`/g, "").trim())
    .filter(Boolean);
  return {
    number: nm ? nm[1] : null,
    title: nm ? nm[2] : heading,
    date: meta["date"] ?? page.updated_at ?? null,
    conceptIds: ids,
    body: lines.slice(i).join("\n"),
  };
}

const longDate = (d: string) => {
  const t = new Date(d);
  return isNaN(t.getTime())
    ? d
    : t.toLocaleDateString([], { weekday: "long", day: "numeric", month: "long", year: "numeric" });
};
const shortDate = (d: string) => {
  const t = new Date(d);
  return isNaN(t.getTime()) ? d : t.toLocaleDateString([], { day: "numeric", month: "short" });
};

/** Saved session pages: a shelf on the left, the page on the right. */
export const NotesView: React.FC<NotesViewProps> = ({
  notes,
  onRefresh,
  desktop,
  concepts,
  onOpenConcept,
}) => {
  const parsed = useMemo(
    () => notes.map((n) => ({ page: n, note: parseNote(n) })),
    [notes]
  );
  const [selected, setSelected] = useState<string>(notes[0]?.filename ?? "");
  const active = parsed.find((p) => p.page.filename === selected) ?? parsed[0] ?? null;
  const byId = useMemo(() => new Map(concepts.map((c) => [c.id, c])), [concepts]);

  return (
    <div className="notes">
      <nav className="notes-shelf" aria-label="Saved lessons">
        <div className="notes-shelf-head">
          <h1>Notes</h1>
          {desktop && (
            <button type="button" className="btn btn-quiet btn-sm" onClick={onRefresh}>
              Refresh
            </button>
          )}
        </div>
        {notes.length === 0 && (
          <p className="rail-note notes-shelf-empty">
            When a lesson ends, Lumen writes it up here as a page you can come back to.
          </p>
        )}
        <ul>
          {parsed.map(({ page, note }) => {
            const on = active?.page.filename === page.filename;
            return (
              <li key={page.filename}>
                <button
                  type="button"
                  className={`note-link ${on ? "is-on" : ""}`}
                  aria-current={on ? "page" : undefined}
                  onClick={() => setSelected(page.filename)}
                >
                  {note.number && <span className="note-link-num">{note.number}</span>}
                  <span className="note-link-title">{note.title}</span>
                  {note.date && (
                    <time className="note-link-date" dateTime={note.date}>
                      {shortDate(note.date)}
                    </time>
                  )}
                </button>
              </li>
            );
          })}
        </ul>
      </nav>

      <article className="note-page">
        {active ? (
          <div className="note-sheet" key={active.page.filename}>
            <header className="note-head">
              {active.note.number && (
                <p className="note-session">Session {active.note.number}</p>
              )}
              <h1 className="note-title">{active.note.title}</h1>
              {active.note.date && (
                <time className="note-date" dateTime={active.note.date}>
                  {longDate(active.note.date)}
                </time>
              )}
              {active.note.conceptIds.length > 0 && (
                <div className="note-concepts" aria-label="Ideas covered">
                  {active.note.conceptIds.map((id) => {
                    const c = byId.get(id);
                    return (
                      <button
                        key={id}
                        type="button"
                        className="concept-chip"
                        disabled={!c}
                        onClick={() => c && onOpenConcept(c.id)}
                        title={c ? `Find ${c.name} on your map` : undefined}
                      >
                        <i
                          style={{
                            background: c ? masteryColor(c.mastery) : "var(--text-faint)",
                            color: c ? masteryColor(c.mastery) : "var(--text-faint)",
                          }}
                        />
                        {c?.name ?? id}
                      </button>
                    );
                  })}
                </div>
              )}
            </header>
            <RichMarkdown content={active.note.body} className="prose" />
          </div>
        ) : (
          <div className="note-empty">
            <p className="note-empty-title">No pages yet</p>
            <p>
              At the end of a lesson, ask Lumen to write up the session. The page lands here, with
              the ideas it covered linked back to your map.
            </p>
          </div>
        )}
      </article>
    </div>
  );
};

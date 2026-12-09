import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { PenLine, Search, X } from "lucide-react";
import type { ConceptNode, MasteryPoint, NotebookPage } from "../types/lumen";
import { endOfDay, masteryAt } from "../lib/history";
import { masteryColor } from "../lib/light";
import { ConceptLinkLayer, LiveProse, useConceptMatcher } from "./LiveProse";

const MINE_KEY = "lumen.myNotes";
const LIT = 0.6;

function readMine(): Record<string, string> {
  try {
    return JSON.parse(localStorage.getItem(MINE_KEY) ?? "{}") ?? {};
  } catch {
    return {};
  }
}

/** Wrap every match of `q` under `root` in <mark>, skipping maths. */
function highlight(root: HTMLElement, q: string) {
  root.querySelectorAll("mark.find").forEach((m) => m.replaceWith(...Array.from(m.childNodes)));
  root.normalize();
  if (q.length < 2) return 0;
  const re = new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "gi");
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
    acceptNode: (n) => (n.parentElement?.closest(".katex, textarea") ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT),
  });
  const nodes: Text[] = [];
  while (walker.nextNode()) nodes.push(walker.currentNode as Text);
  let count = 0;
  for (let node of nodes) {
    re.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = re.exec(node.data))) {
      const mid = node.splitText(m.index);
      const tail = mid.splitText(m[0].length);
      const mark = document.createElement("mark");
      mark.className = "find";
      mark.textContent = mid.data;
      mid.replaceWith(mark);
      count++;
      node = tail;
      re.lastIndex = 0;
    }
  }
  return count;
}

interface NotesViewProps {
  notes: NotebookPage[];
  onRefresh: () => void;
  desktop: boolean;
  concepts: ConceptNode[];
  /** Recorded mastery changes, for "then vs now". */
  history?: MasteryPoint[];
  onOpenConcept: (id: string) => void;
  /** The Ideas / Sessions switch. */
  tabs?: React.ReactNode;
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
    body: hideIds(lines.slice(i).join("\n")),
  };
}

/**
 * The tutor sometimes tags a line with an internal id, as in
 * "Derivative (`misc-deriv-value`)". Those mean nothing to a reader: drop the
 * bracketed ones, and a lone `misc-…` code span becomes plain words.
 */
function hideIds(md: string): string {
  return md
    .replace(/\s*\(`[a-z0-9]+(?:[-_][a-z0-9]+)+`\)/g, "")
    .replace(/`misc-([a-z0-9-]+)`/g, (_, s: string) => s.replace(/-/g, " "));
}

/** One sentence on how the ideas of a session have moved since. */
function sinceLine(xs: { then: number; now: number }[]): string {
  const n = xs.length;
  const lit = xs.filter((x) => x.now >= LIT).length;
  const up = xs.filter((x) => x.now - x.then > 0.005).length;
  const down = xs.filter((x) => x.then - x.now > 0.005).length;
  const parts: string[] = [];
  if (up) parts.push(`${up} brighter`);
  if (down) parts.push(`${down} fading`);
  const moved = parts.length ? `Since this session: ${parts.join(", ")}.` : "Unchanged since this session.";
  return `${moved} ${lit} of ${n} lit now.`;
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
  history = [],
  onOpenConcept,
  tabs,
}) => {
  const parsed = useMemo(
    () => notes.map((n) => ({ page: n, note: parseNote(n) })),
    [notes]
  );
  const [selected, setSelected] = useState<string>(notes[0]?.filename ?? "");
  const [query, setQuery] = useState("");
  const [mine, setMine] = useState(readMine);
  const [savedAt, setSavedAt] = useState<number | null>(null);
  const byId = useMemo(() => new Map(concepts.map((c) => [c.id, c])), [concepts]);
  const matcher = useConceptMatcher(concepts);
  const pageRef = useRef<HTMLElement>(null);
  const sheetRef = useRef<HTMLDivElement>(null);
  const [hits, setHits] = useState(0);

  const q = query.trim().toLowerCase();
  const shown = useMemo(() => {
    if (!q) return parsed;
    return parsed.filter(({ page, note }) => {
      const names = note.conceptIds.map((id) => byId.get(id)?.name ?? id).join(" ");
      return `${note.title} ${note.body} ${names} ${mine[page.filename] ?? ""}`.toLowerCase().includes(q);
    });
  }, [parsed, q, byId, mine]);
  const active = shown.find((p) => p.page.filename === selected) ?? shown[0] ?? null;

  // Mark matches in the open page after it renders (and after concept links are placed).
  useLayoutEffect(() => {
    if (sheetRef.current) setHits(highlight(sheetRef.current, q));
  });

  // Own notes save as you type, quietly.
  useEffect(() => {
    const t = window.setTimeout(() => {
      try {
        localStorage.setItem(MINE_KEY, JSON.stringify(mine));
      } catch {
        /* storage blocked */
      }
    }, 350);
    return () => window.clearTimeout(t);
  }, [mine]);

  // Mastery as it stood when the session was written, from recorded history.
  const thenOf = (id: string, date: string | null) => {
    const c = byId.get(id);
    const when = date ? endOfDay(date) : null;
    if (!c || !when) return c?.mastery ?? 0;
    return masteryAt(history, id, when, c.mastery);
  };
  const litNow = (ids: string[]) => ids.filter((id) => (byId.get(id)?.mastery ?? 0) >= LIT).length;
  const warmth = (ids: string[]) => {
    const ms = ids.map((id) => byId.get(id)?.mastery).filter((m): m is number => m !== undefined);
    return ms.length ? ms.reduce((a, b) => a + b, 0) / ms.length : 0;
  };

  return (
    <div className="notes">
      <nav className="notes-shelf" aria-label="Saved lessons">
        {tabs}
        <div className="notes-shelf-head">
          <h1>Sessions</h1>
          {desktop && (
            <button type="button" className="btn btn-quiet btn-sm" onClick={onRefresh}>
              Refresh
            </button>
          )}
        </div>
        {notes.length > 0 && (
          <label className="notes-search">
            <Search size={14} aria-hidden="true" />
            <input
              value={query}
              placeholder="Search your notes"
              aria-label="Search your notes"
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => e.key === "Escape" && setQuery("")}
            />
            {query && (
              <button type="button" className="icon-btn" aria-label="Clear search" onClick={() => setQuery("")}>
                <X size={13} />
              </button>
            )}
          </label>
        )}
        {q && (
          <p className="notes-search-count">
            {shown.length === 0 ? "No page mentions that." : `${shown.length} page${shown.length > 1 ? "s" : ""}`}
            {active && hits > 0 && ` · ${hits} match${hits > 1 ? "es" : ""} here`}
          </p>
        )}
        {notes.length === 0 && (
          <p className="rail-note notes-shelf-empty">
            When a lesson ends, Lumen writes it up here as a page you can come back to.
          </p>
        )}
        <ul className="notes-timeline">
          {shown.map(({ page, note }) => {
            const on = active?.page.filename === page.filename;
            const w = warmth(note.conceptIds);
            return (
              <li key={page.filename} style={{ ["--w" as string]: masteryColor(w) }}>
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
                  {mine[page.filename]?.trim() && <PenLine size={12} className="note-link-mine" aria-label="Has your notes" />}
                </button>
              </li>
            );
          })}
        </ul>
      </nav>

      <article className="note-page" ref={pageRef}>
        {active ? (
          <div className="note-sheet" key={active.page.filename} ref={sheetRef}>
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
                        {c && (() => {
                          const then = Math.round(thenOf(id, active.note.date) * 100);
                          const now = Math.round(c.mastery * 100);
                          return then === now ? (
                            <span className="concept-chip-pct">{now}%</span>
                          ) : (
                            <span className={`concept-chip-pct ${now > then ? "is-up" : "is-down"}`}>
                              {then} → {now}%
                            </span>
                          );
                        })()}
                      </button>
                    );
                  })}
                </div>
              )}
              {active.note.conceptIds.length > 0 && (
                <p className="note-since">
                  {sinceLine(
                    active.note.conceptIds.map((id) => ({
                      then: thenOf(id, active.note.date),
                      now: byId.get(id)?.mastery ?? 0,
                    }))
                  )}
                  <span className="note-since-bar" aria-hidden="true">
                    {active.note.conceptIds.map((id) => {
                      const m = byId.get(id)?.mastery ?? 0;
                      return <i key={id} style={{ background: masteryColor(m), opacity: 0.35 + m * 0.65 }} />;
                    })}
                  </span>
                </p>
              )}
            </header>
            <LiveProse content={active.note.body} matcher={matcher} />
            <section className="note-mine">
              <h2>
                <PenLine size={15} /> Your notes
                {savedAt && mine[active.page.filename] !== undefined && <span className="note-mine-saved">Saved on this device</span>}
              </h2>
              <textarea
                value={mine[active.page.filename] ?? ""}
                placeholder="What clicked, what's still fuzzy, a question for next time…"
                rows={4}
                onChange={(e) => {
                  const v = e.target.value;
                  setMine((m) => ({ ...m, [active.page.filename]: v }));
                  setSavedAt(Date.now());
                }}
              />
            </section>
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
      <ConceptLinkLayer rootRef={pageRef} matcher={matcher} onOpen={onOpenConcept} onAsk={() => {}} canAsk={false} selectable={false} />
    </div>
  );
};

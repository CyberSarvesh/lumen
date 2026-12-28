// The vault: an Obsidian-style garden of notes, one per idea, that you and the
// tutor tend together. Notes are plain Markdown with [[wikilinks]]; reading mode
// renders them with maths and live links, editing mode autosaves as you type and
// completes [[links]] from your notes and your map. The tutor writes new notes or
// proposes edits, which you review line by line before anything changes.
import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Check, FilePlus2, Link2, MapPin, Pencil, Search, Sparkles, Undo2, X, BookOpen, Wand2, MessageSquareQuote, RotateCcw, Eye, Sun, Trash2 } from "lucide-react";
import type { ConceptNode, ExplainOutcome, NoteTies, VaultNote, VaultRenamed, VaultRequest, VaultSuggestion } from "../types/lumen";
import { TryIt } from "./Inspector";
import { RichMarkdown } from "../lib/markdown";
import { masteryColor, masteryWord } from "../lib/light";
import { fadingFirst, lineDiff, splitFrontMatter, withBody, withField } from "../lib/vault";
import { SUBJECTS, unmappedLinks } from "../lib/growMap";
import { localGraph, tiesFromGraph, type TieEntry } from "../lib/noteGraph";
import { api, isTauriRuntime } from "../lib/tauri";
import { subjectShort } from "../lib/subjects";

const OPEN_KEY = "lumen.vaultOpen";

interface VaultViewProps {
  notes: VaultNote[];
  suggestions: VaultSuggestion[];
  concepts: ConceptNode[];
  onSave: (path: string, content: string) => Promise<VaultNote>;
  onCreate: (title: string, concept?: string | null, body?: string) => Promise<VaultNote>;
  /** Moves the note to the trash; returns its name there, for Undo. */
  onDelete: (path: string) => Promise<string>;
  onRestore: (trashed: string) => Promise<VaultNote>;
  onRename: (path: string, title: string) => Promise<VaultRenamed>;
  onResolve: (id: string, accept: boolean) => Promise<void>;
  onOpenConcept: (id: string) => void;
  onAsk: (text: string, shown?: string) => void;
  /** Explain it back: grade an explanation written from memory. */
  onExplain: (note: VaultNote, text: string) => Promise<ExplainOutcome>;
  /** Notes grow the map: add a linked idea; resolves to its new id. */
  onAddIdea: (name: string, subject: string, restsOn: string[]) => Promise<string>;
  /** Take an idea you added back off the map. */
  onRemoveIdea: (id: string) => Promise<void>;
  canAsk: boolean;
  busy: boolean;
  /** Open a note or start one, from the palette, a lesson or Ctrl+N. */
  request?: VaultRequest | null;
  onRequestHandled?: () => void;
  /** The Ideas / Sessions switch, rendered in the shelf. */
  tabs: React.ReactNode;
}

const ASKS = [
  { label: "Expand", text: "Expand this note: fill in what's missing, in plain words." },
  { label: "Add an example", text: "Add one worked example to this note." },
  { label: "Connect it", text: "Connect this note to what I already know well, with [[links]] to those ideas." },
  { label: "Check my explanation", text: "Read this note as if I wrote it to explain the idea. Point out anything wrong or missing, and suggest a corrected version." },
];

const lc = (s: string) => s.trim().toLowerCase();

export const VaultView: React.FC<VaultViewProps> = (p) => {
  const { notes, suggestions, concepts } = p;
  const [openPath, setOpenPath] = useState<string | null>(() => localStorage.getItem(OPEN_KEY));
  const [query, setQuery] = useState("");
  const [mode, setMode] = useState<"read" | "edit" | "explain">("read");
  const [fade, setFade] = useState(() => localStorage.getItem("lumen.vaultFade") !== "0");
  useEffect(() => localStorage.setItem("lumen.vaultFade", fade ? "1" : "0"), [fade]);
  const [creating, setCreating] = useState<string | null>(null);
  const [reviewing, setReviewing] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const byTitle = useMemo(() => new Map(notes.map((n) => [lc(n.title), n])), [notes]);
  const conceptById = useMemo(() => new Map(concepts.map((c) => [c.id, c])), [concepts]);
  const conceptByName = useMemo(() => new Map(concepts.map((c) => [lc(c.name), c])), [concepts]);

  const note = notes.find((n) => n.path === openPath) ?? notes[0] ?? null;
  // After a delete: a few seconds to take it back.
  const [undo, setUndo] = useState<{ title: string; trashed: string } | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  useEffect(() => {
    if (!undo) return;
    const t = window.setTimeout(() => setUndo(null), 12000);
    return () => window.clearTimeout(t);
  }, [undo]);
  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 4000);
    return () => window.clearTimeout(t);
  }, [toast]);
  useEffect(() => {
    if (note) localStorage.setItem(OPEN_KEY, note.path);
  }, [note]);

  const open = useCallback((path: string, m: "read" | "edit" | "explain" = "read") => {
    setOpenPath(path);
    setMode(m);
    setReviewing(null);
    setError(null);
  }, []);

  // A request from elsewhere: each one is acted on once (by its n), including
  // the one that was waiting when the vault mounted.
  const handled = useRef(0);
  const newRef = useRef<HTMLInputElement>(null);

  // Ctrl+E switches the open note between reading and editing.
  const noteRef = useRef(note);
  noteRef.current = note;
  const reviewRef = useRef(reviewing);
  reviewRef.current = reviewing;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey || e.key.toLowerCase() !== "e") return;
      if (!noteRef.current || reviewRef.current) return;
      e.preventDefault();
      setMode((m) => (m === "edit" ? "read" : "edit"));
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  useEffect(() => {
    const r = p.request;
    if (!r || r.n === handled.current) return;
    handled.current = r.n;
    if (r.kind === "open") {
      if (notes.some((x) => x.path === r.path)) open(r.path);
    } else {
      setCreating((c) => c ?? "");
      window.setTimeout(() => newRef.current?.focus(), 0);
    }
    p.onRequestHandled?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p.request, notes, open]);

  /** Follow a [[link]]: open the note, or create it (Obsidian does the same). */
  const follow = useCallback(
    async (target: string) => {
      const hit = byTitle.get(lc(target));
      if (hit) return open(hit.path);
      const c = conceptByName.get(lc(target));
      const created = await p.onCreate(c?.name ?? target, c?.id ?? null, "");
      open(created.path, "edit");
    },
    [byTitle, conceptByName, open, p]
  );

  const shown = useMemo(() => {
    const q = lc(query);
    if (!q) return notes;
    return notes.filter((n) => lc(`${n.title} ${n.body} ${n.tags.join(" ")}`).includes(q));
  }, [notes, query]);

  const pendingFor = (path: string) => suggestions.filter((s) => s.path === path);

  // A note's idea, by its concept field or its title.
  const conceptOf = useCallback(
    (n: VaultNote) => (n.concept ? conceptById.get(n.concept) : undefined) ?? conceptByName.get(lc(n.title)),
    [conceptById, conceptByName]
  );
  // Fading first, so the notes worth a look today are at the top (not while searching).
  const groups = useMemo(
    () => (query.trim() ? { fading: [], rest: shown } : fadingFirst(shown, conceptOf)),
    [shown, query, conceptOf]
  );

  // On the desktop, a note's ties come from the vault's mirror in Relate (Note
  // nodes with LINKS_TO, MENTIONS and ABOUT), asked again whenever the notes or
  // the map change. The preview matches [[link]] text instead.
  const [graphTies, setGraphTies] = useState<{ path: string; ties: NoteTies } | null>(null);
  const notePath = note?.path ?? null;
  useEffect(() => {
    if (!notePath || !isTauriRuntime()) return;
    let live = true;
    api
      .noteTies(notePath)
      .then((ties) => live && setGraphTies({ path: notePath, ties }))
      .catch((e) => {
        console.warn("Relate could not answer this note's ties; matching links instead:", e);
        if (live) setGraphTies(null);
      });
    return () => {
      live = false;
    };
  }, [notePath, notes, concepts]);
  const ties = graphTies && graphTies.path === notePath ? graphTies.ties : null;
  const tieEntries: TieEntry[] | undefined = useMemo(
    () => (note && ties ? tiesFromGraph(note, ties) : undefined),
    [note, ties]
  );

  // Backlinks: notes that link to this one, or to its concept's name (from
  // Relate on the desktop, from link text in the preview).
  const backlinks = useMemo(() => {
    if (!note) return [];
    const names = new Set([lc(note.title)]);
    const c = note.concept ? conceptById.get(note.concept) : undefined;
    if (c) names.add(lc(c.name));
    const back = ties ? new Set(ties.back.map((b) => b.path)) : null;
    return notes
      .filter((n) => n.path !== note.path && (back ? back.has(n.path) : n.links.some((l) => names.has(lc(l)))))
      .map((n) => {
        const line =
          n.body.split(/\r?\n/).find((l) => [...names].some((nm) => l.toLowerCase().includes(`[[${nm}`))) ?? "";
        return { note: n, line: line.replace(/[#>*-]\s*/g, "").trim() };
      });
  }, [note, notes, conceptById]);

  const createNamed = async (title: string) => {
    const t = title.trim();
    if (!t) return setCreating(null);
    const existing = byTitle.get(lc(t));
    if (existing) {
      setCreating(null);
      return open(existing.path);
    }
    const c = conceptByName.get(lc(t));
    const n = await p.onCreate(c?.name ?? t, c?.id ?? null, "");
    setCreating(null);
    open(n.path, "edit");
  };

  const concept = note?.concept ? conceptById.get(note.concept) : undefined;
  const pending = note ? pendingFor(note.path) : [];
  const review = pending.find((s) => s.id === reviewing) ?? null;

  return (
    <div className="vault">
      <nav className="vault-shelf" aria-label="Vault notes">
        {p.tabs}
        <div className="vault-tools">
          <label className="notes-search">
            <Search size={14} aria-hidden="true" />
            <input
              value={query}
              placeholder="Search the vault"
              aria-label="Search the vault"
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => e.key === "Escape" && setQuery("")}
            />
          </label>
          <button type="button" className="icon-btn" title="New note (Ctrl+N)" aria-label="New note" aria-keyshortcuts="Control+N" onClick={() => setCreating("")}>
            <FilePlus2 size={16} />
          </button>
        </div>
        {creating !== null && (
          <form
            className="vault-new"
            onSubmit={(e) => {
              e.preventDefault();
              createNamed(creating);
            }}
          >
            <input
              ref={newRef}
              autoFocus
              value={creating}
              placeholder="Title or idea, then Enter"
              list="vault-concepts"
              onChange={(e) => setCreating(e.target.value)}
              onKeyDown={(e) => e.key === "Escape" && setCreating(null)}
              onBlur={() => !creating && setCreating(null)}
            />
            <datalist id="vault-concepts">
              {concepts
                .filter((c) => !byTitle.has(lc(c.name)))
                .map((c) => (
                  <option key={c.id} value={c.name} />
                ))}
            </datalist>
          </form>
        )}
        <ul className="vault-list">
          {groups.fading.length > 0 && (
            <li className="vault-group" aria-hidden="true">
              Fading <span className="vault-count">{groups.fading.length}</span>
            </li>
          )}
          {[...groups.fading, ...groups.rest].map((n, i) => {
            const c = conceptOf(n);
            const fading = !!c?.due_for_review;
            const sug = pendingFor(n.path).length;
            return (
              <React.Fragment key={n.path}>
                {i === groups.fading.length && i > 0 && (
                  <li className="vault-group" aria-hidden="true">
                    Notes
                  </li>
                )}
                <li>
                  <button
                    type="button"
                    className={`vault-item ${note?.path === n.path ? "is-on" : ""} ${fading ? "is-fading" : ""}`}
                    onClick={() => open(n.path)}
                    title={fading && c ? `${c.name} is fading: a look today keeps it lit` : undefined}
                  >
                    <i
                      style={{ ["--dot" as string]: c ? masteryColor(c.mastery) : "var(--line-strong)" }}
                      aria-hidden="true"
                    />
                    <span className="vault-item-title">
                      <Highlight text={n.title} q={query} />
                      {fading && <span className="sr-only">, fading</span>}
                      {query.trim() && !lc(n.title).includes(lc(query.trim())) && (
                        <span className="vault-item-hit">
                          <Highlight text={snippet(n.body, query)} q={query} />
                        </span>
                      )}
                    </span>
                    {sug > 0 && (
                      <span className="vault-item-sug" title={`${sug} suggestion${sug > 1 ? "s" : ""} from Lumen`}>
                        <Sparkles size={11} />
                      </span>
                    )}
                    <span
                      className="vault-item-links"
                      title={n.links.length ? `Links to ${n.links.length} other idea${n.links.length > 1 ? "s" : ""}` : undefined}
                    >
                      {n.links.length || ""}
                    </span>
                  </button>
                </li>
              </React.Fragment>
            );
          })}
        </ul>
        {notes.length === 0 && (
          <p className="rail-note vault-empty-note">No notes yet. Start one, or ask Lumen to write up what you've learned.</p>
        )}
        {notes.length > 0 && query.trim() && shown.length === 0 && (
          <p className="rail-note vault-empty-note">Nothing in your notes mentions “{query.trim()}”.</p>
        )}
      </nav>

      <article className="vault-page">
        {note ? (
          <div className="vault-sheet" key={note.path}>
            <header className="vault-head">
              {/* Phones have no shelf of notes beside the page. */}
              <select className="vault-pick" aria-label="Note" value={note.path} onChange={(e) => open(e.target.value)}>
                {notes.map((n) => (
                  <option key={n.path} value={n.path}>
                    {n.title}
                  </option>
                ))}
              </select>
              <div className="vault-crumbs">
                {concept && (
                  <button type="button" className="concept-chip" onClick={() => p.onOpenConcept(concept.id)}>
                    <i style={{ background: masteryColor(concept.mastery), color: masteryColor(concept.mastery) }} />
                    {concept.name} <span className="concept-chip-pct">{Math.round(concept.mastery * 100)}%</span>
                  </button>
                )}
              </div>
              <div className="vault-actions">
              {/* Kept in place in every mode (hidden, not removed) so the tabs never jump. */}
              <button
                type="button"
                className={`vault-fade-toggle ${fade ? "is-on" : ""}`}
                aria-pressed={fade}
                onClick={() => setFade((f) => !f)}
                title="Fade what you know well, and mark lines that rest on faint ideas"
                // Nothing to light on a note with no idea and no links; hidden in place otherwise.
                style={{ visibility: mode === "read" ? "visible" : "hidden", display: concept || note.links.length ? undefined : "none" }}
                tabIndex={mode === "read" ? 0 : -1}
              >
                <Sun size={13} /> Light by mastery
              </button>
              <div className="seg-group vault-mode" role="tablist" aria-label="Mode">
                <button type="button" role="tab" aria-selected={mode === "read"} className={mode === "read" ? "is-on" : ""} onClick={() => setMode("read")} title="Read (Ctrl+E)">
                  <BookOpen size={13} /> Read
                </button>
                <button type="button" role="tab" aria-selected={mode === "edit"} className={mode === "edit" ? "is-on" : ""} onClick={() => setMode("edit")} title="Edit (Ctrl+E)">
                  <Pencil size={13} /> Edit
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={mode === "explain"}
                  className={mode === "explain" ? "is-on" : ""}
                  onClick={() => setMode("explain")}
                  title="Explain it back: hide the note and explain the idea from memory"
                >
                  <MessageSquareQuote size={13} /> Explain
                </button>
              </div>
              <DeleteNote
                title={note.title}
                onDelete={async () => {
                  const trashed = await p.onDelete(note.path);
                  setUndo({ title: note.title, trashed });
                }}
              />
              </div>
            </header>

            {pending.length > 0 && !review && mode !== "explain" && (
              <div className="vault-sug-banner" role="status">
                <Sparkles size={15} />
                <p>
                  <b>{pending[0].via ?? "Lumen"} suggests:</b> <WikiText text={pending[0].reason} />
                </p>
                <button type="button" className="btn btn-sm btn-primary" onClick={() => setReviewing(pending[0].id)}>
                  Review
                </button>
              </div>
            )}

            {review ? (
              <SuggestionReview
                s={review}
                current={note.content}
                error={error}
                onAccept={async () => {
                  try {
                    await p.onResolve(review.id, true);
                    setReviewing(null);
                    setError(null);
                  } catch (e) {
                    setError(String(e));
                  }
                }}
                onReject={async () => {
                  await p.onResolve(review.id, false);
                  setReviewing(null);
                  setError(null);
                }}
                onClose={() => setReviewing(null)}
              />
            ) : mode === "edit" ? (
              <NoteEditor
                key={note.path}
                note={note}
                notes={notes}
                concepts={concepts}
                onSave={p.onSave}
                onRename={async (path, title) => {
                  const r = await p.onRename(path, title);
                  if (r.note.path !== path) open(r.note.path, "edit");
                  if (r.relinked.length)
                    setToast(`Renamed. ${r.relinked.length === 1 ? "1 note's link" : `${r.relinked.length} notes' links`} now point${r.relinked.length === 1 ? "s" : ""} here.`);
                  return r;
                }}
              />
            ) : mode === "explain" ? (
              <ExplainPanel
                note={note}
                concept={concept ?? null}
                onExplain={p.onExplain}
                onAsk={p.onAsk}
                canAsk={p.canAsk}
                onDone={() => setMode("read")}
                renderNote={() => (
                  <WikiProse body={note.body} byTitle={byTitle} conceptByName={conceptByName} onFollow={follow} />
                )}
              />
            ) : (
              <>
                <h1 className="vault-title">{note.title}</h1>
                <p className="vault-meta">
                  {note.tags.map((t) => (
                    <span key={t} className="vault-tag">
                      #{t}
                    </span>
                  ))}
                  <span className="vault-file">{note.path}</span>
                </p>
                {note.body.trim() ? (
                  <WikiProse
                    body={note.body}
                    byTitle={byTitle}
                    conceptByName={conceptByName}
                    onFollow={follow}
                    fade={fade}
                    noteConcept={concept ?? null}
                  />
                ) : (
                  <button type="button" className="vault-blank" onClick={() => setMode("edit")}>
                    An empty page. Write what you understand about {note.title} so far, in your own words.
                  </button>
                )}
              </>
            )}

            {!review && mode !== "explain" && <AskBar note={note} onAsk={p.onAsk} canAsk={p.canAsk} busy={p.busy} />}
          </div>
        ) : (
          <div className="note-empty">
            <p className="note-empty-title">Your vault is empty</p>
            <p>One note per idea, linked like your map. Write them yourself, or let Lumen draft them and refine them with you.</p>
            <div className="vault-empty-actions">
              <button type="button" className="btn btn-primary" onClick={() => setCreating("")}>
                <FilePlus2 size={15} /> New note
              </button>
              <button
                type="button"
                className="btn"
                disabled={!p.canAsk}
                onClick={() => p.onAsk("Write vault notes for the ideas I understand best so far, linked to each other.")}
              >
                <Wand2 size={15} /> Ask Lumen to start it
              </button>
            </div>
          </div>
        )}
        {(undo || toast) && (
          <div className="vault-toast" role="status">
            {undo ? (
              <>
                <span>“{undo.title}” moved to the trash.</span>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={async () => {
                    const u = undo;
                    setUndo(null);
                    try {
                      const n = await p.onRestore(u.trashed);
                      open(n.path);
                    } catch (e) {
                      setToast(String(e));
                    }
                  }}
                >
                  <Undo2 size={13} /> Undo
                </button>
              </>
            ) : (
              <span>{toast}</span>
            )}
          </div>
        )}
      </article>

      {note && (
        <aside className="vault-side" aria-label="Links">
          {concept && (
            <section>
              <h2 className="rail-title">On your map</h2>
              <div className="vault-concept" style={{ ["--c" as string]: masteryColor(concept.mastery) }}>
                <p>
                  <span className="chover-dot" /> <b>{concept.name}</b>
                  <span className="chover-pct">{Math.round(concept.mastery * 100)}%</span>
                </p>
                <p className="chover-word">
                  {masteryWord(concept.mastery)}
                  {concept.due_for_review && " · fading"}
                </p>
                <button type="button" className="chover-open" onClick={() => p.onOpenConcept(concept.id)}>
                  <MapPin size={13} /> See it on the map
                </button>
              </div>
            </section>
          )}
          {mode === "read" && fade && (concept || note.links.length > 0) && (
            <section className="vault-fade-legend">
              <h2 className="rail-title">Light by mastery</h2>
              <p className="rail-note">
                <span className="legend-known">Dimmed lines</span> lean on ideas you know well.
              </p>
              <p className="rail-note">
                <i className="legend-dot" aria-hidden="true" /> A dot marks a line that rests on an idea that's still faint: read
                those twice.
              </p>
            </section>
          )}
          {mode !== "explain" && (
            <GrowMap
              note={note}
              concept={concept ?? null}
              concepts={concepts}
              conceptByName={conceptByName}
              canAsk={p.canAsk}
              onAsk={p.onAsk}
              onAdd={p.onAddIdea}
              onRemove={p.onRemoveIdea}
              onOpenConcept={p.onOpenConcept}
            />
          )}
          {mode === "explain" ? (
            <section>
              <h2 className="rail-title">Links hidden</h2>
              <p className="rail-note">While you explain {note.title}, its links stay out of sight so they don't give the answer away.</p>
            </section>
          ) : (
          <>
          <LocalGraph
            note={note}
            notes={notes}
            ties={tieEntries}
            concept={concept ?? null}
            conceptByName={conceptByName}
            onFollow={follow}
          />
          <section>
            <h2 className="rail-title">Backlinks {backlinks.length > 0 && <span className="vault-count">{backlinks.length}</span>}</h2>
            {backlinks.length === 0 ? (
              <p className="rail-note">No other note links here yet.</p>
            ) : (
              <ul className="vault-backlinks">
                {backlinks.map(({ note: n, line }) => (
                  <li key={n.path}>
                    <button type="button" onClick={() => open(n.path)}>
                      <b>{n.title}</b>
                      {line && <span>{line.replace(/\[\[([^\]|#]+)(?:[|#][^\]]*)?\]\]/g, "$1")}</span>}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>
          <section>
            <h2 className="rail-title">Links out</h2>
            {note.links.length === 0 ? (
              <p className="rail-note">Type [[ in a note to link another idea.</p>
            ) : (
              <ul className="vault-out">
                {note.links.map((l) => {
                  const has = byTitle.has(lc(l));
                  const c = conceptByName.get(lc(l));
                  return (
                    <li key={l}>
                      <button type="button" className={has ? "" : "is-missing"} onClick={() => follow(l)} title={has ? `Open ${l}` : `Create a note for ${l}`}>
                        <Link2 size={14} style={c ? { color: masteryColor(c.mastery) } : undefined} />
                        <span>{l}</span>
                        {!has && <em>new</em>}
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
          </>
          )}
        </aside>
      )}
    </div>
  );
};

/* ------------------------------------------------------------ reading */

/** Markdown with maths, where every [[link]] becomes a live link. */
const KNOWN = 0.8;
const WEAK = 0.4;

const WikiProse: React.FC<{
  body: string;
  byTitle: Map<string, VaultNote>;
  conceptByName: Map<string, ConceptNode>;
  onFollow: (target: string) => void;
  /** Fade what you know well; mark what still rests on faint ideas. */
  fade?: boolean;
  /** The idea the note is about, for passages that link nothing. */
  noteConcept?: ConceptNode | null;
}> = ({ body, byTitle, conceptByName, onFollow, fade = false, noteConcept = null }) => {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const root = ref.current;
    if (!root) return;
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
      acceptNode: (n) =>
        n.parentElement?.closest(".katex, code, .wlink, .lumen-visual, .instrument") ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT,
    });
    const nodes: Text[] = [];
    while (walker.nextNode()) nodes.push(walker.currentNode as Text);
    for (let node of nodes) {
      let m: RegExpExecArray | null;
      const re = /\[\[([^\]\n]+)\]\]/;
      while ((m = re.exec(node.data))) {
        const [target, alias] = m[1].split("|");
        const name = target.split("#")[0].trim();
        const mid = node.splitText(m.index);
        const tail = mid.splitText(m[0].length);
        const a = document.createElement("button");
        a.type = "button";
        a.className = `wlink ${byTitle.has(lc(name)) ? "is-note" : "is-missing"}`;
        a.dataset.target = name;
        const c = conceptByName.get(lc(name));
        if (c) a.style.setProperty("--c", masteryColor(c.mastery));
        a.textContent = (alias ?? target).trim();
        a.title = byTitle.has(lc(name)) ? `Open ${name}` : `Create a note for ${name}`;
        mid.replaceWith(a);
        node = tail;
      }
    }
  }, [body, byTitle, conceptByName]);

  // Fading text by mastery: each passage takes the light of the ideas it links
  // to. Passages about ideas you know well step back; passages that rest on a
  // faint idea, or one you hold a misconception about, stay bright and get a
  // mark in the margin. Reading a note shows you where to look.
  useLayoutEffect(() => {
    const root = ref.current;
    if (!root) return;
    const blocks = root.querySelectorAll<HTMLElement>(".prose > :not(ul):not(ol), .prose li");
    for (const b of blocks) {
      b.classList.remove("is-known", "is-weak");
      b.style.removeProperty("--w");
      b.removeAttribute("title");
    }
    if (!fade) return;
    for (const b of blocks) {
      // a list item that holds a nested list is judged by its own line only
      if (b.tagName === "LI" && b.querySelector("li")) continue;
      if (b.tagName === "P" && b.closest("li")) continue;
      const linked = [...b.querySelectorAll<HTMLElement>(".wlink")]
        .map((l) => conceptByName.get(lc(l.dataset.target ?? "")))
        .filter((c): c is ConceptNode => !!c);
      // Only a link earns a mark: a note about a faint idea would otherwise
      // dot every line. The note's own idea only decides what fades.
      const judged = linked.length ? linked : noteConcept ? [noteConcept] : [];
      if (!judged.length) continue;
      const weakest = judged.reduce((w, c) =>
        (c.unresolved_misconception_count > 0 ? -1 : c.mastery) < (w.unresolved_misconception_count > 0 ? -1 : w.mastery) ? c : w
      );
      if (linked.length && (weakest.unresolved_misconception_count > 0 || weakest.mastery < WEAK)) {
        b.classList.add("is-weak");
        b.style.setProperty("--w", weakest.unresolved_misconception_count > 0 ? "var(--shadow)" : masteryColor(weakest.mastery));
        b.title =
          weakest.unresolved_misconception_count > 0
            ? `Rests on ${weakest.name}, which you hold a misconception about`
            : `Rests on ${weakest.name}, still faint (${Math.round(weakest.mastery * 100)}%)`;
      } else if (judged.every((c) => c.mastery >= KNOWN && c.unresolved_misconception_count === 0)) {
        b.classList.add("is-known");
        b.title = "You know this well";
      }
    }
  }, [body, fade, conceptByName, noteConcept, byTitle]);

  return (
    <div
      ref={ref}
      className={`vault-prose ${fade ? "is-fading" : ""}`}
      onClick={(e) => {
        const t = (e.target as HTMLElement).closest<HTMLElement>(".wlink");
        if (t?.dataset.target) onFollow(t.dataset.target);
      }}
    >
      <RichMarkdown content={body} className="prose" />
      {noteConcept && <TryIt conceptId={noteConcept.id} />}
    </div>
  );
};

/** `text` with every match of `q` marked. */
const Highlight: React.FC<{ text: string; q: string }> = ({ text, q }) => {
  const k = q.trim();
  if (!k) return <>{text}</>;
  const parts = text.split(new RegExp(`(${k.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")})`, "gi"));
  return <>{parts.map((s, i) => (i % 2 ? <mark key={i}>{s}</mark> : s))}</>;
};

/** A few words around the first match of `q` in a note's body. */
function snippet(body: string, q: string): string {
  const plain = body.replace(/```[\s\S]*?```/g, " ").replace(/\[\[([^\]|#]+)[^\]]*\]\]/g, "$1").replace(/[#*_`>$]/g, "").replace(/\s+/g, " ");
  const i = plain.toLowerCase().indexOf(q.trim().toLowerCase());
  if (i < 0) return "";
  const from = Math.max(0, i - 24);
  return `${from > 0 ? "…" : ""}${plain.slice(from, i + q.trim().length + 36).trim()}…`;
}

/** Delete, asked twice in place: the note goes to the vault's .trash folder. */
const DeleteNote: React.FC<{ title: string; onDelete: () => Promise<void> }> = ({ title, onDelete }) => {
  const [asking, setAsking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (!asking)
    return (
      <button type="button" className="icon-btn vault-delete" onClick={() => setAsking(true)} title={`Delete “${title}”`} aria-label={`Delete ${title}`}>
        <Trash2 size={14} />
      </button>
    );
  return (
    <>
    <button type="button" className="icon-btn vault-delete" aria-hidden="true" tabIndex={-1} onClick={() => setAsking(false)}>
      <Trash2 size={14} />
    </button>
    <span className="vault-delete-ask" role="alertdialog" aria-label={`Delete ${title}?`}>
      {error ?? `Delete “${title}”?`}
      <button
        type="button"
        className="btn btn-sm vault-delete-yes"
        autoFocus
        onClick={() => onDelete().catch((e) => setError(String(e)))}
      >
        Move to trash
      </button>
      <button type="button" className="btn btn-sm" onClick={() => (setAsking(false), setError(null))}>
        Keep
      </button>
    </span>
    </>
  );
};

/** One line of text with [[links]] shown as names (for banners and reasons). */
const WikiText: React.FC<{ text: string }> = ({ text }) => (
  <>
    {text.split(/(\[\[[^\]]+\]\])/g).map((part, i) =>
      part.startsWith("[[") ? (
        <span key={i} className="wlink-inline">
          {part.slice(2, -2).split("|").pop()}
        </span>
      ) : (
        <React.Fragment key={i}>{part}</React.Fragment>
      )
    )}
  </>
);

/* ------------------------------------------------------------ editing */

interface Option {
  label: string;
  hint: string;
  color?: string;
}

/** Pixel position of the caret in a textarea, via a mirror element. */
function caretXY(ta: HTMLTextAreaElement, pos: number) {
  const div = document.createElement("div");
  const cs = getComputedStyle(ta);
  for (const prop of [
    "boxSizing", "width", "paddingTop", "paddingRight", "paddingBottom", "paddingLeft", "borderTopWidth",
    "borderLeftWidth", "fontFamily", "fontSize", "fontWeight", "lineHeight", "letterSpacing", "whiteSpace", "wordWrap",
  ] as const) {
    div.style[prop] = cs[prop];
  }
  div.style.position = "absolute";
  div.style.visibility = "hidden";
  div.style.whiteSpace = "pre-wrap";
  div.style.overflowWrap = "break-word";
  div.textContent = ta.value.slice(0, pos);
  const mark = document.createElement("span");
  mark.textContent = "​";
  div.appendChild(mark);
  document.body.appendChild(div);
  const x = mark.offsetLeft;
  const y = mark.offsetTop + parseFloat(cs.lineHeight || "20");
  document.body.removeChild(div);
  return { x, y: y - ta.scrollTop };
}

const NoteEditor: React.FC<{
  note: VaultNote;
  notes: VaultNote[];
  concepts: ConceptNode[];
  onSave: (path: string, content: string) => Promise<VaultNote>;
  onRename: (path: string, title: string) => Promise<VaultRenamed>;
}> = ({ note, notes, concepts, onSave, onRename }) => {
  const [title, setTitle] = useState(note.title);
  const [conceptId, setConceptId] = useState(note.concept ?? "");
  const [body, setBody] = useState(() => note.body.replace(/^(\r?\n)+/, "").replace(/^\s+$/, ""));
  const [status, setStatus] = useState<"saved" | "saving" | "dirty">("saved");
  const [ac, setAc] = useState<{ q: string; start: number; x: number; y: number; i: number } | null>(null);
  const ta = useRef<HTMLTextAreaElement>(null);
  const base = useRef(note.content);
  const dirty = useRef(false);

  // Take outside changes (an accepted suggestion) when there's nothing unsaved here.
  useEffect(() => {
    if (!dirty.current && note.content !== base.current) {
      base.current = note.content;
      setTitle(note.title);
      setConceptId(note.concept ?? "");
      setBody(note.body.replace(/^(\r?\n)+/, "").replace(/^\s+$/, ""));
    }
  }, [note]);

  // Autosave, quietly. The title isn't part of it: a new title renames the
  // note (file and links) once you're done typing it.
  const timer = useRef<number | undefined>(undefined);
  const saveNow = useCallback(async () => {
    window.clearTimeout(timer.current);
    if (!dirty.current) return;
    setStatus("saving");
    let content = withBody(base.current, `\n${body}`);
    const fm = splitFrontMatter(base.current).fields;
    if (conceptId !== (fm.concept ?? "")) content = withField(content, "concept", conceptId);
    const saved = await onSave(note.path, content);
    base.current = saved.content;
    dirty.current = false;
    setStatus("saved");
  }, [body, conceptId, note.path, onSave]);
  useEffect(() => {
    if (!dirty.current) return;
    setStatus("dirty");
    timer.current = window.setTimeout(saveNow, 650);
    return () => window.clearTimeout(timer.current);
  }, [saveNow]);

  // Leaving the page before the timer runs out must not lose the last words.
  const flush = useRef(saveNow);
  flush.current = saveNow;
  useEffect(() => () => void flush.current(), []);

  const [renameError, setRenameError] = useState<string | null>(null);
  const commitTitle = async () => {
    const t = title.trim();
    if (!t) return setTitle(note.title);
    if (t === note.title) return;
    try {
      await saveNow();
      await onRename(note.path, t);
      setRenameError(null);
    } catch (e) {
      setRenameError(String(e));
    }
  };

  const options: Option[] = useMemo(() => {
    if (!ac) return [];
    const q = lc(ac.q);
    const seen = new Set<string>();
    const out: Option[] = [];
    for (const n of notes) {
      if (lc(n.title).includes(q) && !seen.has(lc(n.title))) {
        seen.add(lc(n.title));
        out.push({ label: n.title, hint: "note" });
      }
    }
    for (const c of concepts) {
      if (lc(c.name).includes(q) && !seen.has(lc(c.name))) {
        seen.add(lc(c.name));
        out.push({ label: c.name, hint: `${Math.round(c.mastery * 100)}% on your map`, color: masteryColor(c.mastery) });
      }
    }
    return out
      .sort((a, b) => Number(!lc(a.label).startsWith(q)) - Number(!lc(b.label).startsWith(q)))
      .slice(0, 7);
  }, [ac, notes, concepts]);

  // The page scrolls, not the textarea: grow it to fit so the caret, the
  // autocomplete and the ask bar never fight over a small inner scroll box.
  useLayoutEffect(() => {
    const el = ta.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${el.scrollHeight}px`;
  }, [body]);

  const detect = (el: HTMLTextAreaElement) => {
    const upto = el.value.slice(0, el.selectionStart);
    const m = upto.match(/\[\[([^\]\n|#]*)$/);
    if (!m) return setAc(null);
    const start = el.selectionStart - m[1].length;
    const { x, y } = caretXY(el, start);
    setAc((prev) => ({ q: m[1], start, x, y, i: prev && prev.start === start ? prev.i : 0 }));
  };

  const insert = (label: string) => {
    const el = ta.current;
    if (!el || !ac) return;
    const after = el.value.slice(el.selectionStart);
    const close = after.startsWith("]]") ? "" : "]]";
    const next = el.value.slice(0, ac.start) + label + close + after;
    const caret = ac.start + label.length + 2;
    dirty.current = true;
    setBody(next);
    setAc(null);
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(caret, caret);
    });
  };

  return (
    <div className="vault-editor">
      <input
        className="vault-title-input"
        value={title}
        aria-label="Title"
        title="Press Enter to rename. Links to this note follow the new name."
        onChange={(e) => setTitle(e.target.value)}
        onBlur={commitTitle}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            ta.current?.focus();
          } else if (e.key === "Escape") {
            setTitle(note.title);
          }
        }}
      />
      {renameError && <p className="vault-review-warn">{renameError}</p>}
      <label className="vault-concept-pick">
        <MapPin size={13} aria-hidden="true" />
        <span>On your map</span>
        <select
          value={conceptId}
          onChange={(e) => {
            dirty.current = true;
            setConceptId(e.target.value);
          }}
        >
          <option value="">Not linked to an idea</option>
          {conceptId && !concepts.some((c) => c.id === conceptId) && <option value={conceptId}>{conceptId}</option>}
          {[...concepts]
            .sort((a, b) => a.name.localeCompare(b.name))
            .map((c) => (
              <option key={c.id} value={c.id}>
                {c.name} · {Math.round(c.mastery * 100)}%
              </option>
            ))}
        </select>
      </label>
      <div className="vault-ta-wrap">
        <textarea
          ref={ta}
          className="vault-ta"
          value={body}
          spellCheck
          placeholder="Write in your own words. Use $…$ for maths and [[ to link another idea."
          onChange={(e) => {
            dirty.current = true;
            setBody(e.target.value);
            detect(e.target);
          }}
          onClick={(e) => detect(e.currentTarget)}
          onBlur={() => window.setTimeout(() => setAc(null), 120)}
          onKeyDown={(e) => {
            if (!ac || options.length === 0) return;
            if (e.key === "ArrowDown" || e.key === "ArrowUp") {
              e.preventDefault();
              const d = e.key === "ArrowDown" ? 1 : -1;
              setAc({ ...ac, i: (ac.i + d + options.length) % options.length });
            } else if (e.key === "Enter" || e.key === "Tab") {
              e.preventDefault();
              insert(options[ac.i].label);
            } else if (e.key === "Escape") {
              setAc(null);
            }
          }}
        />
        {ac && options.length > 0 && (
          <ul className="vault-ac" style={{ left: Math.min(ac.x, 420), top: ac.y + 6 }} role="listbox">
            {options.map((o, i) => (
              <li key={o.label} role="option" aria-selected={i === ac.i}>
                <button
                  type="button"
                  className={i === ac.i ? "is-on" : ""}
                  onMouseDown={(e) => {
                    e.preventDefault();
                    insert(o.label);
                  }}
                >
                  <i style={{ background: o.color ?? "var(--line-strong)" }} />
                  <span>{o.label}</span>
                  <em>{o.hint}</em>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
      <p className={`vault-status is-${status}`}>
        {status === "saved" ? "Saved" : status === "saving" ? "Saving…" : "Editing"} · {note.path}
      </p>
    </div>
  );
};

/* ------------------------------------------------------------ suggestions */

/** [[Target|shown]] → shown, [[Target]] → Target: the words as the note will read. */
const linksAsNames = (md: string) => md.replace(/\[\[([^\]|#\n]+)(?:#[^\]|\n]*)?(?:\|([^\]\n]+))?\]\]/g, (_, t: string, a?: string) => a ?? t);

const SuggestionReview: React.FC<{
  s: VaultSuggestion;
  current: string;
  error: string | null;
  onAccept: () => void;
  onReject: () => void;
  onClose: () => void;
}> = ({ s, current, error, onAccept, onReject, onClose }) => {
  const lines = useMemo(() => lineDiff(splitFrontMatter(s.before).body, splitFrontMatter(s.after).body), [s]);
  const [view, setView] = useState<"preview" | "changes">("preview");
  const stale = current !== s.before;
  const added = lines.filter((l) => l.kind === "add").length;
  const removed = lines.filter((l) => l.kind === "del").length;
  return (
    <section className="vault-review" aria-label="Suggested change">
      <header>
        <p className="vault-review-k">
          <Sparkles size={14} /> Suggested by {s.via ?? "Lumen"}
        </p>
        <p className="vault-review-reason">
          <WikiText text={s.reason} />
        </p>
        <p className="vault-review-stat">
          {added + removed === 0 ? (
            "No change to the text: the note already says this."
          ) : (
            <>
              <span className="is-add">+{added}</span> <span className="is-del">−{removed}</span> lines
            </>
          )}
        </p>
        <button type="button" className="icon-btn" aria-label="Close review" onClick={onClose}>
          <X size={16} />
        </button>
      </header>
      <div className="seg-group vault-mode vault-review-view" role="tablist" aria-label="Show">
        <button type="button" role="tab" aria-selected={view === "preview"} className={view === "preview" ? "is-on" : ""} onClick={() => setView("preview")}>
          <Eye size={13} /> As it will read
        </button>
        <button type="button" role="tab" aria-selected={view === "changes"} className={view === "changes" ? "is-on" : ""} onClick={() => setView("changes")}>
          <Pencil size={13} /> Line changes
        </button>
      </div>
      {view === "preview" ? (
        <div className="vault-review-preview">
          <RichMarkdown content={linksAsNames(splitFrontMatter(s.after).body)} className="prose" />
        </div>
      ) : (
        <ol className="vault-diff">
          {lines.map((l, i) => (
            <li key={i} className={`is-${l.kind}`}>
              <span aria-hidden="true">{l.kind === "add" ? "+" : l.kind === "del" ? "−" : " "}</span>
              <code>{l.text || " "}</code>
            </li>
          ))}
        </ol>
      )}
      {(stale || error) && (
        <p className="vault-review-warn">
          {error ?? "You've edited this note since Lumen suggested this, so accepting it would overwrite your changes. Reject it, or ask again."}
        </p>
      )}
      <div className="vault-review-actions">
        <button type="button" className="btn btn-primary" disabled={stale} onClick={onAccept}>
          <Check size={15} /> Accept
        </button>
        <button type="button" className="btn" onClick={onReject}>
          <Undo2 size={15} /> Reject
        </button>
      </div>
    </section>
  );
};

/* ------------------------------------------------------------ asking */

const AskBar: React.FC<{ note: VaultNote; onAsk: (t: string, shown?: string) => void; canAsk: boolean; busy: boolean }> = ({
  note,
  onAsk,
  canAsk,
  busy,
}) => {
  const [text, setText] = useState("");
  const send = (req: string) => {
    const r = req.trim();
    if (!r || !canAsk || busy) return;
    onAsk(
      `About my vault note [[${note.title}]] (\`${note.path}\`): ${r} Read it with vault_read first, then use vault_suggest_edit so I can review the change.`,
      `About my note [[${note.title}]]: ${r}`
    );
    setText("");
  };
  return (
    <div className={`vault-ask ${busy ? "is-busy" : ""}`}>
      <div className="vault-ask-chips">
        {ASKS.map((a) => (
          <button key={a.label} type="button" className="composer-chip" disabled={!canAsk || busy} onClick={() => send(a.text)}>
            {a.label}
          </button>
        ))}
      </div>
      <form
        className="vault-ask-field"
        onSubmit={(e) => {
          e.preventDefault();
          send(text);
        }}
      >
        <Wand2 size={15} aria-hidden="true" />
        <input
          value={text}
          disabled={!canAsk}
          placeholder={canAsk ? `Ask Lumen to improve "${note.title}"…` : "Lumen edits notes in the desktop app"}
          onChange={(e) => setText(e.target.value)}
        />
        {busy && <span className="vault-ask-busy">Lumen is working…</span>}
      </form>
    </div>
  );
};

/* ------------------------------------------------------------ explain it back */

const VERDICT: [number, string][] = [
  [0.75, "You can explain this."],
  [0.5, "Most of it is there."],
  [0.25, "Parts of it are there."],
  [0, "Not yet in your own words."],
];

/**
 * Explain it back. The note is hidden; you explain the idea from memory, as if
 * to a friend who missed the lesson. The Assessor checks it against the note's
 * key points (its links, bold phrases and headings) and lights the map by how
 * much you could say. Being able to explain it is the real test of knowing it.
 */
const ExplainPanel: React.FC<{
  note: VaultNote;
  concept: ConceptNode | null;
  onExplain: (note: VaultNote, text: string) => Promise<ExplainOutcome>;
  onAsk: (t: string, shown?: string) => void;
  canAsk: boolean;
  onDone: () => void;
  renderNote: () => React.ReactNode;
}> = ({ note, concept, onExplain, onAsk, canAsk, onDone, renderNote }) => {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{ out: ExplainOutcome; before: number } | null>(null);
  const [peek, setPeek] = useState(false);
  const ta = useRef<HTMLTextAreaElement>(null);
  const nWords = text.trim() ? text.trim().split(/\s+/).length : 0;

  useEffect(() => {
    ta.current?.focus();
  }, []);

  const submit = async () => {
    if (!text.trim() || busy) return;
    setBusy(true);
    setError(null);
    const before = concept?.mastery ?? 0;
    try {
      const out = await onExplain(note, text);
      setResult({ out, before });
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  if (!result) {
    return (
      <section className="explain" aria-label={`Explain ${note.title}`}>
        <p className="explain-k">
          <MessageSquareQuote size={14} /> Explain it back
        </p>
        <h1 className="vault-title explain-title">{note.title}</h1>
        <p className="explain-lede">
          From memory, as if to a friend who missed the lesson. The note stays hidden until you're done; Lumen checks what
          you say against its key points.
        </p>
        {!concept && (
          <p className="explain-warn">
            This note isn't linked to an idea on your map yet, so there's nothing to light up. Pick its idea under the title in Edit, or
            just practise here.
          </p>
        )}
        <textarea
          ref={ta}
          className="explain-ta"
          value={text}
          placeholder={`${note.title} is…`}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
              e.preventDefault();
              void submit();
            }
          }}
        />
        {error && <p className="explain-warn">{error}</p>}
        <div className="explain-actions">
          <span className="explain-count">
            {nWords} {nWords === 1 ? "word" : "words"}
            {nWords > 0 && nWords < 15 && " · a few more sentences gives a fairer check"}
          </span>
          <button type="button" className="btn" onClick={onDone}>
            Cancel
          </button>
          <button type="button" className="btn btn-primary" disabled={!text.trim() || busy || !concept} onClick={() => void submit()}>
            <Check size={15} /> {busy ? "Checking…" : "Check my explanation"}
          </button>
        </div>
      </section>
    );
  }

  const { out, before } = result;
  const total = out.covered.length + out.missed.length;
  const verdict = VERDICT.find(([t]) => out.score >= t)![1];
  const pct = Math.round(out.score * 100);
  return (
    <section className="explain is-result" aria-label="How your explanation went">
      <div className="explain-score" style={{ ["--p" as string]: out.score, ["--c" as string]: masteryColor(out.new_mastery) }}>
        <svg viewBox="0 0 64 64" aria-hidden="true">
          <circle cx="32" cy="32" r="27" className="explain-ring-bg" />
          <circle cx="32" cy="32" r="27" className="explain-ring" pathLength={100} strokeDasharray={`${pct} 100`} />
        </svg>
        <span>{pct}%</span>
      </div>
      <h2 className="explain-verdict">{verdict}</h2>
      <p className="explain-sub">
        {total > 0 ? (
          <>
            You covered {out.covered.length} of the {total} key points in your note
            {out.too_short ? ", but it was short, so it counts for less" : ""}.
          </>
        ) : (
          <>This note has no links, bold phrases or headings to check against, so this is a light check.</>
        )}{" "}
        {concept && (
          <>
            {concept.name}{" "}
            {out.mastery_delta > 0.0005
              ? `brightened from ${Math.round(before * 100)}% to ${Math.round(out.new_mastery * 100)}%.`
              : out.mastery_delta < -0.0005
                ? `dimmed a little, to ${Math.round(out.new_mastery * 100)}%.`
                : `stays at ${Math.round(out.new_mastery * 100)}%.`}
          </>
        )}
      </p>

      {out.covered.length > 0 && (
        <div className="explain-group">
          <h3>You explained</h3>
          <ul className="explain-chips">
            {out.covered.map((k) => (
              <li key={k} className="is-hit">
                <Check size={12} /> {k}
              </li>
            ))}
          </ul>
        </div>
      )}
      {out.missed.length > 0 && (
        <div className="explain-group">
          <h3>Not in your explanation yet</h3>
          <ul className="explain-chips">
            {out.missed.map((k) => (
              <li key={k} className="is-miss">
                {k}
              </li>
            ))}
          </ul>
        </div>
      )}

      <blockquote className="explain-quote">{text}</blockquote>

      <div className="explain-actions">
        <button type="button" className="btn" onClick={() => setPeek((x) => !x)}>
          <Eye size={15} /> {peek ? "Hide the note" : "Compare with the note"}
        </button>
        <button
          type="button"
          className="btn"
          onClick={() => {
            setResult(null);
            setPeek(false);
          }}
        >
          <RotateCcw size={15} /> Try again
        </button>
        <button
          type="button"
          className="btn"
          disabled={!canAsk}
          title={canAsk ? undefined : "Lumen gives feedback in the desktop app"}
          onClick={() =>
            onAsk(
              `I explained my vault note [[${note.title}]] (\`${note.path}\`) from memory: "${text.trim()}". ` +
                (out.missed.length ? `The check says I left out: ${out.missed.join(", ")}. ` : "") +
                "Read the note with vault_read, then tell me briefly what I got right, anything I said that is wrong, and the one thing most worth adding. Don't edit the note."
            )
          }
        >
          <Wand2 size={15} /> Ask Lumen for feedback
        </button>
        <button type="button" className="btn btn-primary" onClick={onDone}>
          Done
        </button>
      </div>
      {peek && <div className="explain-peek">{renderNote()}</div>}
    </section>
  );
};

/* ------------------------------------------------------------ notes grow the map */


/**
 * Notes grow the map. A [[link]] to an idea that isn't on the map yet can be
 * added from here: it starts faint, resting on the ideas you pick (by default
 * the one this note is about), or Lumen can place it with the right
 * prerequisites. The vault and the map stop being two separate worlds.
 */
const GrowMap: React.FC<{
  note: VaultNote;
  concept: ConceptNode | null;
  concepts: ConceptNode[];
  conceptByName: Map<string, ConceptNode>;
  canAsk: boolean;
  onAsk: (t: string, shown?: string) => void;
  onAdd: (name: string, subject: string, restsOn: string[]) => Promise<string>;
  onRemove: (id: string) => Promise<void>;
  onOpenConcept: (id: string) => void;
}> = ({ note, concept, concepts, conceptByName, canAsk, onAsk, onAdd, onRemove, onOpenConcept }) => {
  const missing = useMemo(() => unmappedLinks(note.links, concepts), [note.links, concepts]);
  const [open, setOpen] = useState<string | null>(null);
  const [added, setAdded] = useState<{ name: string; id: string }[]>([]);
  const [undoErr, setUndoErr] = useState<string | null>(null);
  useEffect(() => {
    setOpen(null);
    setAdded([]);
    setUndoErr(null);
  }, [note.path]);
  // An idea taken off the map elsewhere drops out of the list here too.
  const shown = added.filter((a) => concepts.some((c) => c.id === a.id));

  // What a new idea could rest on: this note's idea and the mapped ideas it links.
  const candidates = useMemo(() => {
    const out: ConceptNode[] = [];
    if (concept) out.push(concept);
    for (const l of note.links) {
      const c = conceptByName.get(lc(l));
      if (c && !out.some((o) => o.id === c.id)) out.push(c);
    }
    return out;
  }, [concept, note.links, conceptByName]);

  if (!missing.length && !shown.length) return null;
  return (
    <section className="grow">
      <h2 className="rail-title">
        Not on your map yet {missing.length > 0 && <span className="vault-count">{missing.length}</span>}
      </h2>
      <ul className="grow-list">
        {shown.map((a) => (
          <li key={a.id} className="grow-added">
            <Check size={12} /> <b>{a.name}</b> is on your map.{" "}
            <button type="button" className="link-btn" onClick={() => onOpenConcept(a.id)}>
              See it
            </button>
            {" · "}
            <button
              type="button"
              className="link-btn"
              onClick={async () => {
                setUndoErr(null);
                try {
                  await onRemove(a.id);
                  setAdded((xs) => xs.filter((x) => x.id !== a.id));
                } catch (e) {
                  setUndoErr(String(e instanceof Error ? e.message : e));
                }
              }}
            >
              Undo
            </button>
          </li>
        ))}
        {undoErr && (
          <li className="grow-error" role="alert">
            {undoErr}
          </li>
        )}
        {missing.map((name) =>
          open === name ? (
            <li key={name}>
              <GrowForm
                name={name}
                defaultSubject={concept?.subject ?? "maths"}
                candidates={candidates}
                defaultRests={concept ? [concept.id] : []}
                canAsk={canAsk}
                onCancel={() => setOpen(null)}
                onAsk={() => {
                  onAsk(
                    `My note [[${note.title}]] links [[${name}]], which isn't on my map. Add it as an idea with add_concept, ` +
                      `connect it with add_edge to the ideas it rests on (PREREQUISITE_OF) and any it relates to, ` +
                      `then tell me in a sentence where it sits and why.`
                  );
                  setOpen(null);
                }}
                onAdd={async (subject, rests) => {
                  const id = await onAdd(name, subject, rests);
                  setAdded((a) => [...a, { name, id }]);
                  setOpen(null);
                }}
              />
            </li>
          ) : (
            <li key={name} className="grow-row">
              <span className="grow-name">{name}</span>
              <button type="button" className="btn-ghost-sm" onClick={() => setOpen(name)}>
                <MapPin size={12} /> Add to map
              </button>
            </li>
          )
        )}
      </ul>
    </section>
  );
};

const GrowForm: React.FC<{
  name: string;
  defaultSubject: string;
  candidates: ConceptNode[];
  defaultRests: string[];
  canAsk: boolean;
  onCancel: () => void;
  onAsk: () => void;
  onAdd: (subject: string, restsOn: string[]) => Promise<void>;
}> = ({ name, defaultSubject, candidates, defaultRests, canAsk, onCancel, onAsk, onAdd }) => {
  const [subject, setSubject] = useState((SUBJECTS as readonly string[]).includes(defaultSubject) ? defaultSubject : "maths");
  const [rests, setRests] = useState<string[]>(defaultRests);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <form
      className="grow-form"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        setError(null);
        try {
          await onAdd(subject, rests);
        } catch (err) {
          setError(err instanceof Error ? err.message : String(err));
          setBusy(false);
        }
      }}
    >
      <p className="grow-form-title">
        Add <b>{name}</b> to your map
      </p>
      <div className="grow-field" role="radiogroup" aria-label="Subject">
        {SUBJECTS.map((s) => (
          <button
            key={s}
            type="button"
            role="radio"
            aria-checked={subject === s}
            className={`grow-chip ${subject === s ? "is-on" : ""}`}
            onClick={() => setSubject(s)}
          >
            {subjectShort(s)}
          </button>
        ))}
      </div>
      {candidates.length > 0 && (
        <>
          <p className="grow-label">It rests on</p>
          <div className="grow-field">
            {candidates.map((c) => {
              const on = rests.includes(c.id);
              return (
                <button
                  key={c.id}
                  type="button"
                  aria-pressed={on}
                  className={`grow-chip ${on ? "is-on" : ""}`}
                  style={{ ["--c" as string]: masteryColor(c.mastery) }}
                  onClick={() => setRests((r) => (on ? r.filter((x) => x !== c.id) : [...r, c.id]))}
                >
                  <i /> {c.name}
                </button>
              );
            })}
          </div>
        </>
      )}
      {error && <p className="grow-error">{error}</p>}
      <div className="grow-actions">
        <button type="submit" className="btn btn-sm btn-primary" disabled={busy}>
          {busy ? "Adding…" : "Add"}
        </button>
        <button
          type="button"
          className="btn btn-sm"
          disabled={!canAsk}
          title={canAsk ? "Lumen picks what it rests on" : "Lumen places ideas in the desktop app"}
          onClick={onAsk}
        >
          <Wand2 size={13} /> Let Lumen place it
        </button>
        <button type="button" className="btn btn-sm" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </form>
  );
};

/* ------------------------------------------------------------ local graph */

const LG_W = 226;
const LG_H = 176;
const short = (t: string) => (t.length > 18 ? `${t.slice(0, 16).trimEnd()}…` : t);

/**
 * The note's neighbourhood, Obsidian-style: this note in the middle, notes
 * that link here on the left, notes and ideas it links to on the right, both
 * ways on top. Each star takes its idea's light; a hollow one has no note yet.
 */
const LocalGraph: React.FC<{
  note: VaultNote;
  notes: VaultNote[];
  /** Ties from Relate (desktop); without them, ties come from link text. */
  ties?: TieEntry[];
  concept: ConceptNode | null;
  conceptByName: Map<string, ConceptNode>;
  onFollow: (title: string) => void;
}> = ({ note, notes, ties, concept, conceptByName, onFollow }) => {
  const g = useMemo(
    () => localGraph(note, notes, LG_W, LG_H, concept ? [concept.name] : [], ties),
    [note, notes, concept, ties]
  );
  const [hover, setHover] = useState<string | null>(null);
  if (g.nodes.length < 2) return null;
  const at = new Map(g.nodes.map((n) => [n.key, n]));
  // Only as tall as the stars in it, with room for their names.
  const top = Math.min(...g.nodes.map((n) => n.y)) - 24;
  const tall = Math.max(...g.nodes.map((n) => n.y)) + 24 - top;
  const colorOf = (key: string, title: string) => {
    const c = key === g.nodes[0].key ? concept ?? conceptByName.get(key) : conceptByName.get(lc(title));
    return c ? masteryColor(c.mastery) : "var(--text-faint)";
  };
  const lit = (a: string, b: string) => !hover || hover === a || hover === b;
  return (
    <section className="lgraph">
      <h2 className="rail-title">Neighbourhood</h2>
      <svg viewBox={`0 ${top} ${LG_W} ${tall}`} className="lgraph-svg" role="group" aria-label={`Notes linked with ${note.title}`}>
        {g.edges.map(([a, b]) => {
          const p = at.get(a)!;
          const q = at.get(b)!;
          return (
            <line
              key={`${a}|${b}`}
              x1={p.x}
              y1={p.y}
              x2={q.x}
              y2={q.y}
              className={`lgraph-edge ${a === g.nodes[0].key ? "is-spoke" : ""} ${lit(a, b) ? "" : "is-dim"}`}
            />
          );
        })}
        {g.nodes.map((n, i) => {
          const self = i === 0;
          const col = colorOf(n.key, n.title);
          const dim = hover && hover !== n.key && !g.edges.some(([a, b]) => (a === hover && b === n.key) || (b === hover && a === n.key));
          const labelBelow = self || n.y >= LG_H / 2 - 4;
          return (
            <g
              key={n.key}
              className={`lgraph-node ${self ? "is-self" : ""} ${n.exists ? "" : "is-missing"} ${dim ? "is-dim" : ""}`}
              transform={`translate(${n.x} ${n.y})`}
              style={{ ["--c" as string]: col }}
              onMouseEnter={() => setHover(n.key)}
              onMouseLeave={() => setHover(null)}
              onClick={() => !self && onFollow(n.title)}
              role={self ? undefined : "button"}
              tabIndex={self ? undefined : 0}
              aria-label={self ? undefined : `${n.exists ? "Open" : "Create"} ${n.title}`}
              onKeyDown={(e) => {
                if (!self && (e.key === "Enter" || e.key === " ")) {
                  e.preventDefault();
                  onFollow(n.title);
                }
              }}
            >
              <title>{`${n.title}${n.tie === "back" ? " links here" : n.tie === "out" ? "" : n.tie === "both" ? " (linked both ways)" : ""}`}</title>
              <circle r={14} className="lgraph-hit" />
              <circle r={self ? 6.5 : 4.2} className="lgraph-dot" />
              <text y={labelBelow ? (self ? 17 : 14) : -9} textAnchor="middle" className="lgraph-label">
                {short(n.title)}
              </text>
            </g>
          );
        })}
      </svg>
      <p className="lgraph-key">
        <span>← links here</span>
        <span>links out →</span>
      </p>
    </section>
  );
};

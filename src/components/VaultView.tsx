// The vault: an Obsidian-style garden of notes, one per idea, that you and the
// tutor tend together. Notes are plain Markdown with [[wikilinks]]; reading mode
// renders them with maths and live links, editing mode autosaves as you type and
// completes [[links]] from your notes and your map. The tutor writes new notes or
// proposes edits, which you review line by line before anything changes.
import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Check, FilePlus2, Link2, MapPin, Pencil, Search, Sparkles, Undo2, X, BookOpen, Wand2 } from "lucide-react";
import type { ConceptNode, VaultNote, VaultSuggestion } from "../types/lumen";
import { RichMarkdown } from "../lib/markdown";
import { masteryColor, masteryWord } from "../lib/light";
import { lineDiff, splitFrontMatter, withBody, withField } from "../lib/vault";

const OPEN_KEY = "lumen.vaultOpen";

interface VaultViewProps {
  notes: VaultNote[];
  suggestions: VaultSuggestion[];
  concepts: ConceptNode[];
  onSave: (path: string, content: string) => Promise<VaultNote>;
  onCreate: (title: string, concept?: string | null, body?: string) => Promise<VaultNote>;
  onResolve: (id: string, accept: boolean) => Promise<void>;
  onOpenConcept: (id: string) => void;
  onAsk: (text: string) => void;
  canAsk: boolean;
  busy: boolean;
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
  const [mode, setMode] = useState<"read" | "edit">("read");
  const [creating, setCreating] = useState<string | null>(null);
  const [reviewing, setReviewing] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const byTitle = useMemo(() => new Map(notes.map((n) => [lc(n.title), n])), [notes]);
  const conceptById = useMemo(() => new Map(concepts.map((c) => [c.id, c])), [concepts]);
  const conceptByName = useMemo(() => new Map(concepts.map((c) => [lc(c.name), c])), [concepts]);

  const note = notes.find((n) => n.path === openPath) ?? notes[0] ?? null;
  useEffect(() => {
    if (note) localStorage.setItem(OPEN_KEY, note.path);
  }, [note]);

  const open = useCallback((path: string, m: "read" | "edit" = "read") => {
    setOpenPath(path);
    setMode(m);
    setReviewing(null);
    setError(null);
  }, []);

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

  // Backlinks: notes whose [[links]] point at this note's title or its concept's name.
  const backlinks = useMemo(() => {
    if (!note) return [];
    const names = new Set([lc(note.title)]);
    const c = note.concept ? conceptById.get(note.concept) : undefined;
    if (c) names.add(lc(c.name));
    return notes
      .filter((n) => n.path !== note.path && n.links.some((l) => names.has(lc(l))))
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
          <button type="button" className="icon-btn" title="New note" aria-label="New note" onClick={() => setCreating("")}>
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
              autoFocus
              value={creating}
              placeholder="Name the idea"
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
          {shown.map((n) => {
            const c = n.concept ? conceptById.get(n.concept) : undefined;
            const sug = pendingFor(n.path).length;
            return (
              <li key={n.path}>
                <button
                  type="button"
                  className={`vault-item ${note?.path === n.path ? "is-on" : ""}`}
                  onClick={() => open(n.path)}
                >
                  <i style={{ background: c ? masteryColor(c.mastery) : "var(--line-strong)" }} aria-hidden="true" />
                  <span className="vault-item-title">{n.title}</span>
                  {sug > 0 && (
                    <span className="vault-item-sug" title={`${sug} suggestion${sug > 1 ? "s" : ""} from Lumen`}>
                      <Sparkles size={11} />
                    </span>
                  )}
                  <span className="vault-item-links">{n.links.length || ""}</span>
                </button>
              </li>
            );
          })}
        </ul>
        {notes.length === 0 && (
          <p className="rail-note vault-empty-note">No notes yet. Start one, or ask Lumen to write up what you've learned.</p>
        )}
      </nav>

      <article className="vault-page">
        {note ? (
          <div className="vault-sheet" key={note.path}>
            <header className="vault-head">
              <div className="vault-crumbs">
                {concept && (
                  <button type="button" className="concept-chip" onClick={() => p.onOpenConcept(concept.id)}>
                    <i style={{ background: masteryColor(concept.mastery), color: masteryColor(concept.mastery) }} />
                    {concept.name} <span className="concept-chip-pct">{Math.round(concept.mastery * 100)}%</span>
                  </button>
                )}
                {note.tags.map((t) => (
                  <span key={t} className="vault-tag">
                    #{t}
                  </span>
                ))}
                <span className="vault-file">{note.path}</span>
              </div>
              <div className="seg-group vault-mode" role="tablist" aria-label="Mode">
                <button type="button" role="tab" aria-selected={mode === "read"} className={mode === "read" ? "is-on" : ""} onClick={() => setMode("read")}>
                  <BookOpen size={13} /> Read
                </button>
                <button type="button" role="tab" aria-selected={mode === "edit"} className={mode === "edit" ? "is-on" : ""} onClick={() => setMode("edit")}>
                  <Pencil size={13} /> Edit
                </button>
              </div>
            </header>

            {pending.length > 0 && !review && (
              <div className="vault-sug-banner" role="status">
                <Sparkles size={15} />
                <p>
                  <b>Lumen suggests:</b> <WikiText text={pending[0].reason} />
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
              <NoteEditor note={note} notes={notes} concepts={concepts} onSave={p.onSave} />
            ) : (
              <>
                <h1 className="vault-title">{note.title}</h1>
                {note.body.trim() ? (
                  <WikiProse body={note.body} byTitle={byTitle} conceptByName={conceptByName} onFollow={follow} />
                ) : (
                  <button type="button" className="vault-blank" onClick={() => setMode("edit")}>
                    An empty page. Write what you understand about {note.title} so far, in your own words.
                  </button>
                )}
              </>
            )}

            {!review && <AskBar note={note} onAsk={p.onAsk} canAsk={p.canAsk} busy={p.busy} />}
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
                        <Link2 size={12} />
                        <span style={c ? { color: masteryColor(c.mastery) } : undefined}>{l}</span>
                        {!has && <em>new</em>}
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        </aside>
      )}
    </div>
  );
};

/* ------------------------------------------------------------ reading */

/** Markdown with maths, where every [[link]] becomes a live link. */
const WikiProse: React.FC<{
  body: string;
  byTitle: Map<string, VaultNote>;
  conceptByName: Map<string, ConceptNode>;
  onFollow: (target: string) => void;
}> = ({ body, byTitle, conceptByName, onFollow }) => {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const root = ref.current;
    if (!root) return;
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
      acceptNode: (n) =>
        n.parentElement?.closest(".katex, code, .wlink") ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT,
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
  return (
    <div
      ref={ref}
      className="vault-prose"
      onClick={(e) => {
        const t = (e.target as HTMLElement).closest<HTMLElement>(".wlink");
        if (t?.dataset.target) onFollow(t.dataset.target);
      }}
    >
      <RichMarkdown content={body} className="prose" />
    </div>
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
}> = ({ note, notes, concepts, onSave }) => {
  const [title, setTitle] = useState(note.title);
  const [body, setBody] = useState(() => note.body.replace(/^\n/, ""));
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
      setBody(note.body.replace(/^\n/, ""));
    }
  }, [note]);

  // Autosave, quietly.
  useEffect(() => {
    if (!dirty.current) return;
    setStatus("dirty");
    const t = window.setTimeout(async () => {
      setStatus("saving");
      let content = withBody(base.current, `\n${body}`);
      if (title.trim() && title.trim() !== splitFrontMatter(base.current).fields.title) {
        content = withField(content, "title", title.trim());
      }
      const saved = await onSave(note.path, content);
      base.current = saved.content;
      dirty.current = false;
      setStatus("saved");
    }, 650);
    return () => window.clearTimeout(t);
  }, [body, title, note.path, onSave]);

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
        onChange={(e) => {
          dirty.current = true;
          setTitle(e.target.value);
        }}
      />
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

const SuggestionReview: React.FC<{
  s: VaultSuggestion;
  current: string;
  error: string | null;
  onAccept: () => void;
  onReject: () => void;
  onClose: () => void;
}> = ({ s, current, error, onAccept, onReject, onClose }) => {
  const lines = useMemo(() => lineDiff(splitFrontMatter(s.before).body, splitFrontMatter(s.after).body), [s]);
  const stale = current !== s.before;
  const added = lines.filter((l) => l.kind === "add").length;
  const removed = lines.filter((l) => l.kind === "del").length;
  return (
    <section className="vault-review" aria-label="Suggested change">
      <header>
        <p className="vault-review-k">
          <Sparkles size={14} /> Suggested by Lumen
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
      <ol className="vault-diff">
        {lines.map((l, i) => (
          <li key={i} className={`is-${l.kind}`}>
            <span aria-hidden="true">{l.kind === "add" ? "+" : l.kind === "del" ? "−" : " "}</span>
            <code>{l.text || " "}</code>
          </li>
        ))}
      </ol>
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

const AskBar: React.FC<{ note: VaultNote; onAsk: (t: string) => void; canAsk: boolean; busy: boolean }> = ({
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
      `About my vault note [[${note.title}]] (\`${note.path}\`): ${r} Read it with vault_read first, then use vault_suggest_edit so I can review the change.`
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

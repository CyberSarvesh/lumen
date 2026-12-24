// The tutor's prose, wired to the map. The first mention of each idea in a turn
// becomes a quiet link coloured by how well you know it: hover for a card,
// click to see it on the map. Selecting any passage offers to ask about it.
import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Lightbulb, MapPin, MessageCircleQuestion, Shapes } from "lucide-react";
import type { ConceptNode } from "../types/lumen";
import { RichMarkdown } from "../lib/markdown";
import { masteryColor, masteryWord } from "../lib/light";

const SKIP = "code, pre, a, .katex, .math-display, .clink, .lumen-visual, .instrument";

interface Matcher {
  re: RegExp;
  byName: Map<string, ConceptNode>;
  byId: Map<string, ConceptNode>;
}

function escapeRe(s: string) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function useConceptMatcher(concepts: ConceptNode[]): Matcher | null {
  return useMemo(() => {
    const named = concepts.filter((c) => c.name.length >= 4);
    if (named.length === 0) return null;
    const byName = new Map(named.map((c) => [c.name.toLowerCase(), c]));
    const byId = new Map(concepts.map((c) => [c.id, c]));
    const alts = [...byName.keys()].sort((a, b) => b.length - a.length).map(escapeRe);
    return { re: new RegExp(`\\b(${alts.join("|")})s?\\b`, "gi"), byName, byId };
  }, [concepts]);
}

function link(doc: Document, c: ConceptNode, text: string) {
  const span = doc.createElement("span");
  span.className = "clink";
  span.dataset.id = c.id;
  span.tabIndex = 0;
  span.setAttribute("role", "link");
  span.style.setProperty("--c", masteryColor(c.mastery));
  span.textContent = text;
  return span;
}

/** Wrap the first mention of each concept under `root`. Idempotent. */
function linkify(root: HTMLElement, m: Matcher) {
  const seen = new Set(Array.from(root.querySelectorAll<HTMLElement>(".clink")).map((el) => el.dataset.id));
  // `concept-id` in code: the tutor's own way of naming an idea.
  root.querySelectorAll("code").forEach((code) => {
    const c = m.byId.get(code.textContent?.trim() ?? "");
    if (!c || code.closest(".clink")) return;
    const span = link(root.ownerDocument, c, c.name);
    code.replaceWith(span);
    seen.add(c.id);
  });
  const walker = root.ownerDocument.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
    acceptNode: (n) => (n.parentElement?.closest(SKIP) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT),
  });
  const nodes: Text[] = [];
  while (walker.nextNode()) nodes.push(walker.currentNode as Text);
  for (let node of nodes) {
    m.re.lastIndex = 0;
    let hit: RegExpExecArray | null;
    while ((hit = m.re.exec(node.data))) {
      const c = m.byName.get(hit[1].toLowerCase());
      if (!c || seen.has(c.id)) continue;
      seen.add(c.id);
      const mid = node.splitText(hit.index);
      const tail = mid.splitText(hit[0].length);
      mid.replaceWith(link(root.ownerDocument, c, hit[0]));
      // Carry on in what's left of this text node.
      node = tail;
      m.re.lastIndex = 0;
    }
  }
}

/** Keep link colours current as mastery changes. */
function recolour(root: HTMLElement, m: Matcher) {
  root.querySelectorAll<HTMLElement>(".clink").forEach((el) => {
    const c = m.byId.get(el.dataset.id ?? "");
    if (c) el.style.setProperty("--c", masteryColor(c.mastery));
  });
}

interface LiveProseProps {
  content: string;
  matcher: Matcher | null;
  /** More of it may still come. */
  writing?: boolean;
}

export const LiveProse: React.FC<LiveProseProps> = ({ content, matcher, writing }) => {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (ref.current && matcher) linkify(ref.current, matcher);
  }, [content, matcher]);
  useEffect(() => {
    if (ref.current && matcher) recolour(ref.current, matcher);
  }, [matcher]);
  return (
    <div ref={ref} className="live-prose">
      <RichMarkdown content={content} className="prose" writing={writing} />
    </div>
  );
};

/* -------------------------------------------------------------- hover card */

interface Card {
  c: ConceptNode;
  x: number;
  y: number;
  below: boolean;
}

/** One listener for the whole lesson: hover cards and clicks on concept links. */
export const ConceptLinkLayer: React.FC<{
  rootRef: React.RefObject<HTMLElement | null>;
  matcher: Matcher | null;
  onOpen: (id: string) => void;
  onAsk: (text: string) => void;
  canAsk: boolean;
  /** Offer select-to-ask on prose selections. */
  selectable?: boolean;
}> = ({ rootRef, matcher, onOpen, onAsk, canAsk, selectable = true }) => {
  const [card, setCard] = useState<Card | null>(null);
  const hideT = useRef<number | undefined>(undefined);
  const [sel, setSel] = useState<{ text: string; x: number; y: number } | null>(null);

  const show = useCallback(
    (el: HTMLElement) => {
      const c = matcher?.byId.get(el.dataset.id ?? "");
      if (!c) return;
      window.clearTimeout(hideT.current);
      const r = el.getBoundingClientRect();
      const below = r.top < 220;
      setCard({ c, x: Math.min(window.innerWidth - 300, Math.max(12, r.left + r.width / 2 - 140)), y: below ? r.bottom + 8 : r.top - 8, below });
    },
    [matcher]
  );

  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const over = (e: Event) => {
      const el = (e.target as HTMLElement).closest<HTMLElement>(".clink");
      if (el) show(el);
    };
    const out = (e: Event) => {
      if ((e.target as HTMLElement).closest(".clink")) hideT.current = window.setTimeout(() => setCard(null), 220);
    };
    const click = (e: Event) => {
      const el = (e.target as HTMLElement).closest<HTMLElement>(".clink");
      if (el?.dataset.id) onOpen(el.dataset.id);
    };
    const key = (e: KeyboardEvent) => {
      const el = (e.target as HTMLElement).closest<HTMLElement>(".clink");
      if (el?.dataset.id && e.key === "Enter") onOpen(el.dataset.id);
    };
    const up = () => {
      if (!selectable) return;
      window.setTimeout(() => {
        const s = window.getSelection();
        const text = s?.toString().trim() ?? "";
        if (!s || s.isCollapsed || text.length < 3 || text.length > 400) return setSel(null);
        const node = s.anchorNode?.parentElement;
        if (!node?.closest(".teach .live-prose")) return setSel(null);
        const r = s.getRangeAt(0).getBoundingClientRect();
        setSel({ text, x: Math.min(window.innerWidth - 330, Math.max(12, r.left + r.width / 2 - 150)), y: r.top - 10 });
      }, 0);
    };
    const scroll = () => {
      setSel(null);
      setCard(null);
    };
    root.addEventListener("mouseover", over);
    root.addEventListener("mouseout", out);
    root.addEventListener("click", click);
    root.addEventListener("keydown", key);
    root.addEventListener("mouseup", up);
    root.addEventListener("scroll", scroll, true);
    return () => {
      root.removeEventListener("mouseover", over);
      root.removeEventListener("mouseout", out);
      root.removeEventListener("click", click);
      root.removeEventListener("keydown", key);
      root.removeEventListener("mouseup", up);
      root.removeEventListener("scroll", scroll, true);
    };
  }, [rootRef, show, onOpen, selectable]);

  useEffect(() => {
    if (!sel) return;
    const close = (e: MouseEvent) => {
      if (!(e.target as HTMLElement).closest(".sel-ask")) setSel(null);
    };
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setSel(null);
    window.addEventListener("mousedown", close);
    window.addEventListener("keydown", esc);
    return () => {
      window.removeEventListener("mousedown", close);
      window.removeEventListener("keydown", esc);
    };
  }, [sel]);

  const ask = (prefix: string) => {
    if (!sel) return;
    onAsk(`${prefix} "${sel.text}"`);
    window.getSelection()?.removeAllRanges();
    setSel(null);
  };

  return createPortal(
    <>
      {card && (
        <div
          className={`chover ${card.below ? "is-below" : ""}`}
          style={{ left: card.x, top: card.y, ["--c" as string]: masteryColor(card.c.mastery) }}
          onMouseEnter={() => window.clearTimeout(hideT.current)}
          onMouseLeave={() => setCard(null)}
          role="tooltip"
        >
          <p className="chover-head">
            <span className="chover-dot" />
            <b>{card.c.name}</b>
            <span className="chover-pct">{Math.round(card.c.mastery * 100)}%</span>
          </p>
          <p className="chover-word">
            {masteryWord(card.c.mastery)}
            {card.c.due_for_review && " · fading, due for review"}
            {card.c.unresolved_misconception_count > 0 &&
              ` · ${card.c.unresolved_misconception_count} shadow${card.c.unresolved_misconception_count > 1 ? "s" : ""}`}
          </p>
          {card.c.description && <p className="chover-desc">{card.c.description}</p>}
          <button type="button" className="chover-open" onClick={() => onOpen(card.c.id)}>
            <MapPin size={13} /> See it on the map
          </button>
        </div>
      )}
      {sel && (
        <div className="sel-ask" style={{ left: sel.x, top: sel.y }} role="toolbar" aria-label="Ask about the selection">
          <button type="button" disabled={!canAsk} onClick={() => ask("Explain this part another way:")}>
            <Lightbulb size={14} /> Explain this
          </button>
          <button type="button" disabled={!canAsk} onClick={() => ask("Give me a concrete example of:")}>
            <Shapes size={14} /> Example
          </button>
          <button type="button" disabled={!canAsk} onClick={() => ask("Why is this true?")}>
            <MessageCircleQuestion size={14} /> Why?
          </button>
          {!canAsk && <span className="sel-ask-note">Desktop app only</span>}
        </div>
      )}
    </>,
    document.body
  );
};

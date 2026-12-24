import React from "react";
import { Visual } from "../components/Visual";
import { normalize, VISUAL_TYPES } from "./visual";
import { readLoose } from "./looseJson";
import { EmbeddedInstrument } from "../components/EmbeddedInstrument";
import { ErrorBoundary } from "../components/ErrorBoundary";
import { api } from "./tauri";

/** A drawing or simulation that throws shows a note, not a blank window. */
const Guarded: React.FC<{ source: string; children: React.ReactNode }> = ({ source, children }) => (
  <ErrorBoundary
    where="a drawing"
    resetKey={source}
    fallback={(error) => (
      <figure className="lumen-visual is-error" role="note">
        <figcaption>Couldn't draw this: {error.message}</figcaption>
        <details>
          <summary>Show the source</summary>
          <pre>{source}</pre>
        </details>
      </figure>
    )}
  >
    {children}
  </ErrorBoundary>
);
import katex from "katex";
// Chemistry: \ce{2H2 + O2 -> 2H2O}, \pu{6.02e23 mol-1} inside $...$.
import "katex/contrib/mhchem";

function renderKatex(tex: string, displayMode: boolean): string {
  try {
    return katex.renderToString(tex, {
      displayMode,
      throwOnError: false,
      strict: false,
    });
  } catch {
    return tex;
  }
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function renderInline(line: string): string {
  // Inline math $...$
  const mathTokens: string[] = [];
  let processed = line.replace(/\$([^$\n]+?)\$/g, (_, expr) => {
    const idx = mathTokens.length;
    mathTokens.push(renderKatex(expr.trim(), false));
    return `%%MATH_${idx}%%`;
  });

  // Inline code `...`
  const codeTokens: string[] = [];
  processed = processed.replace(/`([^`]+?)`/g, (_, code) => {
    const idx = codeTokens.length;
    codeTokens.push(`<code>${escapeHtml(code)}</code>`);
    return `%%CODE_${idx}%%`;
  });

  // [text](https://...): only web and mail links; anything else stays text.
  const linkTokens: string[] = [];
  processed = processed.replace(/\[([^\[\]\n]+)\]\(\s*<?([^()\s<>]+)>?\s*\)/g, (_all, text, url) => {
    if (!/^(https?:\/\/|mailto:)/i.test(url)) return text;
    const idx = linkTokens.length;
    const safe = escapeHtml(url).replace(/"/g, "&quot;");
    linkTokens.push(`<a class="xlink" href="${safe}" title="${safe}" rel="noopener noreferrer" target="_blank">${escapeHtml(text)}</a>`);
    return `%%LINK_${idx}%%`;
  });

  processed = escapeHtml(processed);
  processed = processed.replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>");
  processed = processed.replace(/__(.+?)__/g, "<strong>$1</strong>");
  processed = processed.replace(/\*(.+?)\*/g, "<em>$1</em>");
  processed = processed.replace(/(^|[^\p{L}\p{N}_])_([^_\n]+?)_(?=$|[^\p{L}\p{N}_])/gu, "$1<em>$2</em>");
  processed = processed.replace(/~~(.+?)~~/g, "<del>$1</del>");

  processed = processed.replace(/%%LINK_(\d+)%%/g, (_, i) => linkTokens[Number(i)] ?? "");

  processed = processed.replace(/%%CODE_(\d+)%%/g, (_, i) => codeTokens[Number(i)] ?? "");
  processed = processed.replace(/%%MATH_(\d+)%%/g, (_, i) => mathTokens[Number(i)] ?? "");
  return processed;
}

export type Segment =
  | { kind: "text"; text: string }
  | { kind: "fence"; lang: string; body: string; closed: boolean };

/**
 * Split out fenced blocks (```lang … ```). A fence still open at the end (a
 * reply mid-stream, a note mid-edit) is returned with closed: false.
 */
export function splitFences(content: string): Segment[] {
  const out: Segment[] = [];
  const re = /^[ \t]*```[ \t]*([\w-]*)[^\n]*\n([\s\S]*?)^[ \t]*```[ \t]*$/gm;
  let last = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(content))) {
    if (m.index > last) out.push({ kind: "text", text: content.slice(last, m.index) });
    out.push({ kind: "fence", lang: m[1].toLowerCase(), body: m[2].replace(/\n$/, ""), closed: true });
    last = m.index + m[0].length;
  }
  const rest = content.slice(last);
  const open = rest.match(/^[ \t]*```[ \t]*([\w-]*)[^\n]*(?:\n([\s\S]*))?$/m);
  if (open && open.index !== undefined) {
    if (open.index > 0) out.push({ kind: "text", text: rest.slice(0, open.index) });
    out.push({ kind: "fence", lang: open[1].toLowerCase(), body: open[2] ?? "", closed: false });
  } else if (rest) out.push({ kind: "text", text: rest });
  return out;
}

const VISUAL_LANGS = new Set(["visual", "plot", "chart", "diagram", "graph", "animation", "simulate", "world"]);
const INSTRUMENT_LANGS = new Set(["instrument", "simulation", "sim"]);
// Fences whose JSON is drawn only if it really is a drawing; otherwise shown as code.
const MAYBE_VISUAL_LANGS = new Set(["", "json", "json5", "js", "javascript"]);

/** Is this fence a drawing? By its label, or (for json / unlabelled) by its contents. */
function isVisualFence(lang: string, body: string, closed: boolean): boolean {
  if (VISUAL_LANGS.has(lang) || (VISUAL_TYPES.has(lang) && !INSTRUMENT_LANGS.has(lang))) return true;
  if (!closed || !MAYBE_VISUAL_LANGS.has(lang) || !body.trim().startsWith("{")) return false;
  if (!normalize(body).ok) return false;
  // Code that merely looks like a drawing, such as {nodes: [], edges: []}, stays code.
  const { value, repaired } = readLoose(body);
  return !repaired || VISUAL_TYPES.has(String((value as { type?: unknown }).type).toLowerCase());
}

/** Lightweight scholarly Markdown + KaTeX renderer, with drawings and simulations. */
export const RichMarkdown: React.FC<{ content: string; className?: string }> = ({
  content: rawContent,
  className = "",
}) => {
  // Text can arrive missing from the AI; draw nothing rather than crash.
  const content = typeof rawContent === "string" ? rawContent : "";
  const blocks: React.ReactNode[] = [];
  splitFences(content).forEach((seg, sIdx) => {
    if (seg.kind === "text") {
      renderText(seg.text, `s${sIdx}`, blocks);
      return;
    }
    const key = `f${sIdx}`;
    const visual = isVisualFence(seg.lang, seg.body, seg.closed);
    if (visual || INSTRUMENT_LANGS.has(seg.lang)) {
      if (!seg.closed) {
        blocks.push(
          <div key={key} className="lumen-visual is-pending">
            Drawing…
          </div>
        );
      } else if (visual || seg.body.trim().startsWith("{")) {
        blocks.push(
          <Guarded key={key} source={seg.body}>
            <Visual source={seg.body} hint={seg.lang} />
          </Guarded>
        );
      } else {
        blocks.push(
          <Guarded key={key} source={seg.body}>
            <EmbeddedInstrument id={seg.body} />
          </Guarded>
        );
      }
      return;
    }
    blocks.push(
      <pre key={key} className="code-block" data-lang={seg.lang || undefined}>
        <code>{seg.body}</code>
      </pre>
    );
  });
  return (
    <div
      className={`scholarly-prose ${className}`}
      onClick={(e) => {
        const a = (e.target as HTMLElement).closest<HTMLAnchorElement>("a.xlink");
        if (!a) return;
        e.preventDefault();
        void api.openExternal(a.getAttribute("href") ?? "");
      }}
    >
      {blocks}
    </div>
  );
};

// ------------------------------------------------------------------ blocks

const RE_HR = /^ {0,3}([-*_])(?: *\1){2,} *$/;
const RE_HEADING = /^ {0,3}(#{1,6})\s+(.*?)\s*#*\s*$/;
const RE_ITEM = /^(\s*)([-*+]|\d{1,9}[.)])\s+(.*)$/;
const RE_TABLE_RULE = /^\s*\|?\s*:?-+:?\s*(\|\s*:?-+:?\s*)*\|?\s*$/;
const isTableStart = (lines: string[], i: number) =>
  lines[i].includes("|") && i + 1 < lines.length && RE_TABLE_RULE.test(lines[i + 1]) && lines[i + 1].includes("-");
const indentOf = (l: string) => (l.match(/^\s*/)?.[0] ?? "").replace(/\t/g, "    ").length;

/** A line that starts a block of its own, so it ends a running paragraph. */
const startsBlock = (lines: string[], i: number) => {
  const l = lines[i];
  return RE_HR.test(l) || RE_HEADING.test(l) || /^\s*>/.test(l) || RE_ITEM.test(l) || isTableStart(lines, i);
};

const cells = (row: string) =>
  row
    .trim()
    .replace(/^\|/, "")
    .replace(/(?<!\\)\|$/, "")
    .split(/(?<!\\)\|/)
    .map((c) => c.trim().replace(/\\\|/g, "|"));

interface Item {
  ordered: boolean;
  start: number;
  indent: number;
  lines: string[];
  children: Item[];
}

/** Nest list items by indentation: an item deeper than the one before belongs to it. */
function buildList(items: Item[]): Item[] {
  const roots: Item[] = [];
  const stack: Item[] = [];
  for (const it of items) {
    while (stack.length && stack[stack.length - 1].indent >= it.indent) stack.pop();
    (stack.length ? stack[stack.length - 1].children : roots).push(it);
    stack.push(it);
  }
  return roots;
}

function renderList(items: Item[], key: string): React.ReactNode {
  // Consecutive items of one kind form one list; a change of kind starts another.
  const groups: Item[][] = [];
  for (const it of items) {
    const g = groups[groups.length - 1];
    if (g && g[0].ordered === it.ordered) g.push(it);
    else groups.push([it]);
  }
  return groups.map((g, gi) => {
    const Tag = g[0].ordered ? "ol" : "ul";
    return (
      <Tag key={`${key}-${gi}`} className="prose-list" start={g[0].ordered && g[0].start !== 1 ? g[0].start : undefined}>
        {g.map((it, ii) => (
          <li key={ii}>
            <span dangerouslySetInnerHTML={{ __html: renderInline(it.lines.join(" ")) }} />
            {it.children.length > 0 && renderList(it.children, `${key}-${gi}-${ii}`)}
          </li>
        ))}
      </Tag>
    );
  });
}

/** Markdown blocks (no fences, no display maths: those are split out first). */
function renderLines(lines: string[], prefix: string, blocks: React.ReactNode[]) {
  let i = 0;
  let n = 0;
  const key = () => `${prefix}-${n++}`;
  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim()) {
      i++;
      continue;
    }
    if (RE_HR.test(line)) {
      blocks.push(<hr key={key()} className="prose-rule" />);
      i++;
      continue;
    }
    const h = line.match(RE_HEADING);
    if (h) {
      // # is the page's own title level, so the body's headings start at h2.
      const Tag = `h${Math.min(6, h[1].length + 1)}` as "h2";
      blocks.push(<Tag key={key()} dangerouslySetInnerHTML={{ __html: renderInline(h[2]) }} />);
      i++;
      continue;
    }
    if (/^\s*>/.test(line)) {
      const inner: string[] = [];
      while (i < lines.length && /^\s*>/.test(lines[i])) inner.push(lines[i++].replace(/^\s*> ?/, ""));
      const kids: React.ReactNode[] = [];
      renderLines(inner, `${prefix}-q${n}`, kids);
      blocks.push(
        <blockquote key={key()} className="prose-quote">
          {kids}
        </blockquote>
      );
      continue;
    }
    if (isTableStart(lines, i)) {
      const head = cells(lines[i]);
      const align = cells(lines[i + 1]).map((c) =>
        c.startsWith(":") && c.endsWith(":") ? ("center" as const) : c.endsWith(":") ? ("right" as const) : undefined
      );
      i += 2;
      const rows: string[][] = [];
      while (i < lines.length && lines[i].trim() && lines[i].includes("|")) rows.push(cells(lines[i++]));
      blocks.push(
        <div key={key()} className="prose-table-wrap">
          <table className="prose-table">
            <thead>
              <tr>
                {head.map((c, ci) => (
                  <th key={ci} style={{ textAlign: align[ci] }} dangerouslySetInnerHTML={{ __html: renderInline(c) }} />
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((r, ri) => (
                <tr key={ri}>
                  {head.map((_, ci) => (
                    <td key={ci} style={{ textAlign: align[ci] }} dangerouslySetInnerHTML={{ __html: renderInline(r[ci] ?? "") }} />
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
      continue;
    }
    if (RE_ITEM.test(line)) {
      const items: Item[] = [];
      while (i < lines.length) {
        const l = lines[i];
        const m = l.match(RE_ITEM);
        if (m) {
          const ordered = /\d/.test(m[2]);
          items.push({ ordered, start: ordered ? parseInt(m[2], 10) : 1, indent: indentOf(m[1]), lines: [m[3]], children: [] });
          i++;
          continue;
        }
        if (!l.trim()) {
          // A blank line ends the list unless the list carries on after it.
          const next = lines[i + 1];
          if (next !== undefined && (RE_ITEM.test(next) || (next.trim() !== "" && indentOf(next) > 0))) {
            i++;
            continue;
          }
          break;
        }
        // An indented line, or a plain line right under an item, continues that item.
        if (indentOf(l) > 0 || (!startsBlock(lines, i) && lines[i - 1]?.trim())) {
          items[items.length - 1].lines.push(l.trim());
          i++;
          continue;
        }
        break;
      }
      blocks.push(<React.Fragment key={key()}>{renderList(buildList(items), `${prefix}-l${n}`)}</React.Fragment>);
      continue;
    }
    // A paragraph: lines run together until a blank line or another block.
    const para: string[] = [];
    while (i < lines.length && lines[i].trim() && (para.length === 0 || !startsBlock(lines, i))) {
      para.push(lines[i]);
      i++;
    }
    // A line ending in two spaces or a backslash keeps its break.
    const html = para
      .map((l, li) => {
        const last = li === para.length - 1;
        const hard = !last && (/ {2,}$/.test(l) || /\\$/.test(l.trimEnd()));
        return renderInline(l.trim().replace(/\\$/, "")) + (hard ? "<br>" : last ? "" : " ");
      })
      .join("");
    blocks.push(<p key={key()} dangerouslySetInnerHTML={{ __html: html }} />);
  }
}

/** \[...\] and \(...\), which many models write, as $$...$$ and $...$. */
export function normalizeMathDelimiters(text: string): string {
  return text
    .replace(/(?<!\\)\\\[([\s\S]+?)(?<!\\)\\\]/g, (_, m: string) => `$$${m}$$`)
    .replace(/(?<!\\)\\\(([\s\S]+?)(?<!\\)\\\)/g, (_, m: string) => `$${m.replace(/\n/g, " ")}$`);
}

function renderText(content: string, prefix: string, blocks: React.ReactNode[]) {
  // Display maths first, so a $$ block can span lines and hold anything.
  const parts = normalizeMathDelimiters(content).split(/(\$\$[\s\S]*?\$\$)/g);
  parts.forEach((part, rawIdx) => {
    const pIdx = `${prefix}-${rawIdx}`;
    if (part.startsWith("$$") && part.endsWith("$$") && part.length > 4) {
      blocks.push(
        <div key={`dm-${pIdx}`} className="math-display" dangerouslySetInnerHTML={{ __html: renderKatex(part.slice(2, -2).trim(), true) }} />
      );
      return;
    }
    renderLines(part.split(/\r?\n/), pIdx, blocks);
  });
}

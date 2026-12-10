import React from "react";
import { Visual } from "../components/Visual";
import { normalize, VISUAL_TYPES } from "./visual";
import { EmbeddedInstrument } from "../components/EmbeddedInstrument";
import { ErrorBoundary } from "../components/ErrorBoundary";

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

  processed = escapeHtml(processed);
  processed = processed.replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>");
  processed = processed.replace(/\*(.+?)\*/g, "<em>$1</em>");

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
  return normalize(body).ok;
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
  return <div className={`scholarly-prose ${className}`}>{blocks}</div>;
};

function renderText(content: string, prefix: string, blocks: React.ReactNode[]) {
  // Split display math $$...$$ first
  const parts = content.split(/(\$\$[\s\S]*?\$\$)/g);

  parts.forEach((rawPart, rawIdx) => {
    const part = rawPart;
    const pIdx = `${prefix}-${rawIdx}`;
    if (part.startsWith("$$") && part.endsWith("$$")) {
      const tex = part.slice(2, -2).trim();
      blocks.push(
        <div
          key={`dm-${pIdx}`}
          className="math-display"
          dangerouslySetInnerHTML={{ __html: renderKatex(tex, true) }}
        />
      );
      return;
    }

    const lines = part.split(/\r?\n/);
    let listItems: string[] = [];

    const flushList = (key: string) => {
      if (listItems.length > 0) {
        blocks.push(
          <ul key={key} className="prose-list">
            {listItems.map((item, idx) => (
              <li key={idx} dangerouslySetInnerHTML={{ __html: renderInline(item) }} />
            ))}
          </ul>
        );
        listItems = [];
      }
    };

    lines.forEach((line, lIdx) => {
      const trimmed = line.trim();
      if (!trimmed) {
        flushList(`ul-${pIdx}-${lIdx}`);
        return;
      }
      if (trimmed.startsWith("### ")) {
        flushList(`ul-${pIdx}-${lIdx}`);
        blocks.push(
          <h4
            key={`h3-${pIdx}-${lIdx}`}
            dangerouslySetInnerHTML={{ __html: renderInline(trimmed.slice(4)) }}
          />
        );
      } else if (trimmed.startsWith("## ")) {
        flushList(`ul-${pIdx}-${lIdx}`);
        blocks.push(
          <h3
            key={`h2-${pIdx}-${lIdx}`}
            dangerouslySetInnerHTML={{ __html: renderInline(trimmed.slice(3)) }}
          />
        );
      } else if (trimmed.startsWith("# ")) {
        flushList(`ul-${pIdx}-${lIdx}`);
        blocks.push(
          <h2
            key={`h1-${pIdx}-${lIdx}`}
            dangerouslySetInnerHTML={{ __html: renderInline(trimmed.slice(2)) }}
          />
        );
      } else if (trimmed.startsWith("- ") || trimmed.startsWith("* ")) {
        listItems.push(trimmed.slice(2));
      } else if (/^\d+\.\s+/.test(trimmed)) {
        listItems.push(trimmed.replace(/^\d+\.\s+/, ""));
      } else {
        flushList(`ul-${pIdx}-${lIdx}`);
        blocks.push(
          <p
            key={`p-${pIdx}-${lIdx}`}
            dangerouslySetInnerHTML={{ __html: renderInline(trimmed) }}
          />
        );
      }
    });
    flushList(`ul-end-${pIdx}`);
  });
}

import React from "react";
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

/** Lightweight scholarly Markdown + KaTeX renderer. */
export const RichMarkdown: React.FC<{ content: string; className?: string }> = ({
  content,
  className = "",
}) => {
  const blocks: React.ReactNode[] = [];
  // Split display math $$...$$ first
  const parts = content.split(/(\$\$[\s\S]*?\$\$)/g);

  parts.forEach((part, pIdx) => {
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

  return <div className={`scholarly-prose ${className}`}>{blocks}</div>;
};

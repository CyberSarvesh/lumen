// The tutor asking to look something up, and what it found. A search leaves
// this computer only after the learner has seen its exact words and said yes.
import React, { useEffect, useRef, useState } from "react";
import { Search } from "lucide-react";
import type { ToolChip } from "../types/lumen";
import { api } from "../lib/tauri";
import { siteName, sourcesOf } from "../lib/lookup";

export const LookUpAsk: React.FC<{ tool: ToolChip }> = ({ tool }) => {
  const [answered, setAnswered] = useState<"yes" | "no" | null>(null);
  const card = useRef<HTMLDivElement>(null);
  const site = siteName(tool.input.site);

  // In braces: scrollIntoView now returns a promise, which React would take for a clean-up.
  useEffect(() => {
    card.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, []);

  const answer = (allow: boolean) => {
    setAnswered(allow ? "yes" : "no");
    api.answerLookUp(tool.id, allow).catch(() => setAnswered("no"));
  };

  if (answered === "no") return null;
  return (
    <div ref={card} className="keep-card" role="region" aria-label="A search to allow or refuse">
      <Search size={16} aria-hidden="true" />
      <div className="keep-text">
        <p className="keep-title">{answered ? `Searching ${site}…` : `Lumen wants to search ${site}`}</p>
        <p className="keep-sub">
          For “{String(tool.input.query ?? "")}”.{!answered && " Only these words are sent."}
        </p>
      </div>
      {!answered && (
        <div className="keep-actions">
          <button type="button" className="btn btn-sm btn-primary" onClick={() => answer(true)}>
            Search {site}
          </button>
          <button type="button" className="btn btn-sm" onClick={() => answer(false)}>
            Don't search
          </button>
        </div>
      )}
    </div>
  );
};

/** What was really read, from the search itself and not the tutor's word for it. */
export const LookUpSources: React.FC<{ tools: ToolChip[] }> = ({ tools }) => {
  const sources = sourcesOf(tools);
  if (sources.length === 0) return null;
  return (
    <div className="lookup-sources">
      <p>Lumen read the opening or summary of:</p>
      <ul>
        {sources.map((s) => (
          <li key={s.url}>
            <a
              href={s.url}
              onClick={(e) => {
                e.preventDefault();
                void api.openExternal(s.url);
              }}
            >
              {s.title}
            </a>
            <small>{[s.site, s.year].filter(Boolean).join(", ")}</small>
          </li>
        ))}
      </ul>
    </div>
  );
};

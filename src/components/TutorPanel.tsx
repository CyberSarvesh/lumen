import React, { useEffect, useRef, useState } from "react";
import { Send, Database, Sliders, LayoutGrid, CheckCircle2, AlertCircle, Loader2 } from "lucide-react";
import type { AssessorOutcome, CheckCardData, TutorTurn } from "../types/lumen";
import { RichMarkdown } from "../lib/markdown";
import { CheckCard } from "./CheckCard";

interface TutorPanelProps {
  turns: TutorTurn[];
  isStreaming: boolean;
  onSendMessage: (text: string) => void;
  onSubmitCheck: (card: CheckCardData, answer: string) => Promise<AssessorOutcome | null>;
}

const DEMO_PROMPTS = [
  "Teach me gradient descent",
  "What misconceptions are blocking me?",
  "Summarize this session",
];

export const TutorPanel: React.FC<TutorPanelProps> = ({
  turns,
  isStreaming,
  onSendMessage,
  onSubmitCheck,
}) => {
  const [input, setInput] = useState("");
  const endRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [turns, isStreaming]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = input.trim();
    if (!trimmed || isStreaming) return;
    setInput("");
    onSendMessage(trimmed);
  };

  return (
    <aside className="tutor-panel">
      <div className="tutor-header">
        <div>
          <h3>Tutor</h3>
          <span style={{ fontSize: 11, color: "var(--text-muted)" }}>
            Graph-first pedagogy · Relate + Assessor
          </span>
        </div>
        {isStreaming && <Loader2 size={16} className="spin" style={{ color: "var(--accent-primary)" }} />}
      </div>

      <div className="tutor-messages">
        {turns.map((turn) => (
          <div key={turn.id} className={`turn-bubble turn-${turn.role}`}>
            {turn.tools.length > 0 && (
              <div className="tool-chips">
                {turn.tools.map((t) => (
                  <details
                    key={t.id}
                    className={`tool-chip ${t.category} ${t.isError ? "error" : ""}`}
                  >
                    <summary>
                      {t.category === "graph" && <Database size={11} />}
                      {t.category === "component" && <Sliders size={11} />}
                      {t.category === "workspace" && <LayoutGrid size={11} />}
                      <span>{t.name}</span>
                      {t.done ? (
                        t.isError ? <AlertCircle size={11} /> : <CheckCircle2 size={11} />
                      ) : (
                        <Loader2 size={11} />
                      )}
                    </summary>
                    <pre>
                      {JSON.stringify({ input: t.input, output: t.output }, null, 2)}
                    </pre>
                  </details>
                ))}
              </div>
            )}

            {turn.text && <RichMarkdown content={turn.text} />}

            {turn.checkCard && (
              <CheckCard card={turn.checkCard} onSubmit={onSubmitCheck} />
            )}

            {turn.assessorNote && (
              <div className="assessor-pill">
                Assessor TX · {turn.assessorNote.concept_id}: mastery →{" "}
                {Math.round(turn.assessorNote.new_mastery * 100)}% (
                {turn.assessorNote.mastery_delta >= 0 ? "+" : ""}
                {Math.round(turn.assessorNote.mastery_delta * 100)}%)
              </div>
            )}
          </div>
        ))}
        <div ref={endRef} />
      </div>

      <div className="tutor-composer">
        <div className="quick-prompts">
          {DEMO_PROMPTS.map((prompt) => (
            <button
              key={prompt}
              type="button"
              className="chip-btn"
              disabled={isStreaming}
              onClick={() => onSendMessage(prompt)}
            >
              {prompt}
            </button>
          ))}
        </div>

        <form className="composer-row" onSubmit={handleSubmit}>
          <input
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Ask Lumen anything or respond to a check..."
            disabled={isStreaming}
          />
          <button type="submit" className="btn-primary" disabled={isStreaming || !input.trim()}>
            <Send size={14} />
          </button>
        </form>
      </div>
    </aside>
  );
};

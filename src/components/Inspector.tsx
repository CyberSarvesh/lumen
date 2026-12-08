import React, { useEffect, useMemo, useState } from "react";
import { Check, FlaskConical, Route, Waypoints, X } from "lucide-react";
import type { ConceptDetail } from "../types/lumen";
import { api } from "../lib/tauri";
import { masteryColor, masteryWord } from "../lib/light";
import { LIT, simulate, walk, weakestLink, type Analysis } from "../lib/graphMath";

interface InspectorProps {
  conceptId: string;
  analysis: Analysis;
  onClose: () => void;
  onSelect: (id: string) => void;
  onShowPath: (id: string) => void;
  onTeach: (id: string, name: string) => void;
  onSimulate: (id: string) => void;
  onRouteFrom: (id: string) => void;
  simulating: boolean;
  canTeach: boolean;
}

/** Everything the graph knows about one idea, and what you can do with it. */
export const Inspector: React.FC<InspectorProps> = ({
  conceptId,
  analysis,
  onClose,
  onSelect,
  onShowPath,
  onTeach,
  onSimulate,
  onRouteFrom,
  simulating,
  canTeach,
}) => {
  const [detail, setDetail] = useState<ConceptDetail | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    setDetail(null);
    setError(null);
    api
      .getConceptDetail(conceptId)
      .then((d) => live && setDetail(d))
      .catch((e) => live && setError(String(e)));
    return () => {
      live = false;
    };
  }, [conceptId]);

  const derived = useMemo(() => {
    const up = walk(analysis, conceptId, "up");
    const down = walk(analysis, conceptId, "down");
    const sim = simulate(analysis, conceptId);
    const weak = weakestLink(analysis, conceptId);
    return { up, down, sim, weak };
  }, [analysis, conceptId]);

  const c = detail?.concept ?? analysis.byId.get(conceptId) ?? null;
  const open = detail?.misconceptions.filter((m) => !m.resolved) ?? [];
  const prereqs = (analysis.prereqs.get(conceptId) ?? []).map((id) => analysis.byId.get(id)!).filter(Boolean);
  const unlocks = (analysis.unlocks.get(conceptId) ?? []).map((id) => analysis.byId.get(id)!).filter(Boolean);
  const ready = analysis.frontier.has(conceptId);
  const readyIfMastered = new Set(derived.sim.newlyReady);

  const calibration = c
    ? c.confidence - c.mastery > 0.2
      ? "You feel surer than your answers show."
      : c.mastery - c.confidence > 0.2
        ? "You understand this better than you think."
        : "Your confidence matches your answers."
    : "";

  return (
    <aside className="inspector" aria-label="Concept details">
      <button type="button" className="icon-btn inspector-close" onClick={onClose} aria-label="Close (Esc)">
        <X size={16} />
      </button>
      {error && <p className="inspector-error">Couldn't load this concept: {error}</p>}
      {c && (
        <div className="inspector-body" key={c.id}>
          <p className="inspector-subject">{subjectName(c.subject)}</p>
          <h2 className="inspector-title">{c.name}</h2>

          <div className="gauge-row">
            <Gauge value={c.mastery} />
            <div className="gauge-text">
              <p className="gauge-word">{cap(masteryWord(c.mastery))}</p>
              <p className="gauge-sub">
                {Math.round(c.confidence * 100)}% self-rated confidence. {calibration}
              </p>
            </div>
          </div>

          <div className="pills">
            {ready && <span className="pill pill-ready">Ready to learn</span>}
            {!ready && c.mastery < LIT && analysis.nearlyReady.has(c.id) && (
              <span className="pill pill-near">Nearly ready</span>
            )}
            {c.due_for_review && <span className="pill pill-due">Fading · review due</span>}
            {c.unresolved_misconception_count > 0 && <span className="pill pill-shadow">In shadow</span>}
            {prereqs.length === 0 && <span className="pill">Foundation</span>}
            {c.mastery >= 0.85 && <span className="pill pill-lit">Mastered</span>}
          </div>

          <p className="inspector-desc">{c.description}</p>

          {open.map((m) => (
            <div key={m.id} className="shadow-note">
              <p className="shadow-note-head">Casting a shadow</p>
              <p className="shadow-note-body">{m.statement}</p>
            </div>
          ))}

          <div className="reach">
            <div>
              <strong>{derived.up.size}</strong>
              <span>ideas it rests on, all the way down</span>
            </div>
            <div>
              <strong>{derived.down.size}</strong>
              <span>ideas it lights the way to</span>
            </div>
            <div>
              <strong>{derived.sim.newlyReady.length}</strong>
              <span>would become ready if you mastered it</span>
            </div>
          </div>

          {prereqs.length > 0 && (
            <div className="inspector-group">
              <h3>Rests on</h3>
              <ul className="dep-list">
                {prereqs
                  .slice()
                  .sort((a, b) => a.mastery - b.mastery)
                  .map((p) => (
                    <DepRow
                      key={p.id}
                      name={p.name}
                      mastery={p.mastery}
                      tag={derived.weak?.id === p.id && p.mastery < LIT ? "weakest link" : undefined}
                      onClick={() => onSelect(p.id)}
                    />
                  ))}
              </ul>
            </div>
          )}
          {unlocks.length > 0 && (
            <div className="inspector-group">
              <h3>Opens up</h3>
              <ul className="dep-list">
                {unlocks.map((p) => (
                  <DepRow
                    key={p.id}
                    name={p.name}
                    mastery={p.mastery}
                    tag={readyIfMastered.has(p.id) ? "unlocks next" : undefined}
                    good
                    onClick={() => onSelect(p.id)}
                  />
                ))}
              </ul>
            </div>
          )}
          {detail && detail.bridges.length > 0 && (
            <div className="inspector-group">
              <h3>Bridges you already have</h3>
              <div className="chips">
                {detail.bridges.map((b) => (
                  <button key={b.id} type="button" className="chip" onClick={() => onSelect(b.id)}>
                    {b.name}
                  </button>
                ))}
              </div>
            </div>
          )}

          {detail && detail.checks.length > 0 && (
            <div className="inspector-group">
              <h3>Checks so far</h3>
              <ol className="history">
                {detail.checks.map((ch) => (
                  <li key={ch.id} className={!ch.graded ? "is-ungraded" : ch.correct ? "is-right" : "is-wrong"}>
                    <span className="history-dot" aria-hidden="true">
                      {ch.graded && ch.correct ? <Check size={10} strokeWidth={3} /> : null}
                    </span>
                    <div>
                      <p className="history-prompt">{ch.prompt}</p>
                      <p className="history-meta">
                        You said <q>{ch.answer_given}</q> · {fmtDate(ch.at)}
                      </p>
                    </div>
                  </li>
                ))}
              </ol>
            </div>
          )}
          {detail && detail.sessions.length > 0 && (
            <div className="inspector-group">
              <h3>Sessions</h3>
              {detail.sessions.map((s) => (
                <p key={s.id} className="session-note">
                  <span>{fmtDate(s.started_at)}</span> {s.summary}
                </p>
              ))}
            </div>
          )}
          {!detail && !error && (
            <div className="inspector-loading" aria-label="Reading the graph">
              <span className="skel" />
              <span className="skel skel-md" />
            </div>
          )}

          <div className="inspector-actions">
            <button type="button" className="btn btn-primary" disabled={!canTeach} onClick={() => onTeach(c.id, c.name)}>
              Teach me {c.name}
            </button>
            <div className="inspector-actions-row">
              <button type="button" className="btn" onClick={() => onShowPath(c.id)} title="P">
                <Waypoints size={15} /> Path to it
              </button>
              <button
                type="button"
                className={`btn ${simulating ? "is-on" : ""}`}
                onClick={() => onSimulate(c.id)}
                title="S"
              >
                <FlaskConical size={15} /> What if…
              </button>
              <button type="button" className="btn" onClick={() => onRouteFrom(c.id)} title="Shift-click another idea">
                <Route size={15} /> Route
              </button>
            </div>
          </div>
        </div>
      )}
    </aside>
  );
};

const DepRow: React.FC<{ name: string; mastery: number; tag?: string; good?: boolean; onClick: () => void }> = ({
  name,
  mastery,
  tag,
  good,
  onClick,
}) => (
  <li>
    <button type="button" className="dep" onClick={onClick}>
      <span className="dep-name">
        {name}
        {tag && <em className={good ? "dep-tag good" : "dep-tag"}>{tag}</em>}
      </span>
      <span className="dep-bar">
        <span style={{ width: `${Math.max(4, mastery * 100)}%`, background: masteryColor(mastery) }} />
      </span>
      <span className="dep-pct">{Math.round(mastery * 100)}%</span>
    </button>
  </li>
);

/** A dial: the arc burns at the idea's colour temperature. */
const Gauge: React.FC<{ value: number }> = ({ value }) => {
  const r = 34;
  const C = 2 * Math.PI * r;
  const col = masteryColor(value);
  return (
    <svg className="gauge" width="88" height="88" viewBox="0 0 88 88" aria-label={`${Math.round(value * 100)}% understood`}>
      <circle cx="44" cy="44" r={r} className="gauge-track" />
      <circle
        cx="44"
        cy="44"
        r={r}
        className="gauge-arc"
        stroke={col}
        style={{ ["--c" as string]: C, strokeDasharray: C, strokeDashoffset: C * (1 - Math.max(0.02, value)) }}
        transform="rotate(-90 44 44)"
      />
      <text x="44" y="44" className="gauge-num">
        {Math.round(value * 100)}
        <tspan className="gauge-pct">%</tspan>
      </text>
    </svg>
  );
};

function subjectName(s: string) {
  return s === "maths" ? "Mathematics" : s === "physics" ? "Physics" : s === "ai" ? "AI & ML" : s;
}
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
function fmtDate(iso: string) {
  const d = new Date(iso);
  return isNaN(d.getTime()) ? iso : d.toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

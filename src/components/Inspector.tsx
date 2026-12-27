import React, { useEffect, useMemo, useState } from "react";
import { Check, FlaskConical, Route, Waypoints, X } from "lucide-react";
import type { ConceptDetail, MasteryPoint, SimilarIdea } from "../types/lumen";
import { api, isTauriRuntime } from "../lib/tauri";
import { fadedNote, wasLearned } from "../lib/fading";
import { masteryColor, masteryWord } from "../lib/light";
import { MathText } from "../lib/mathText";
import { LIT, simulate, walk, weakestLink, type Analysis } from "../lib/graphMath";
import { subjectLabel } from "../lib/subjects";
import { allManifests } from "@components/index";
import { EmbeddedInstrument } from "./EmbeddedInstrument";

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
  /** Ideas close in meaning (other subjects) the map does not yet link, from Relate's vector search. */
  similar?: SimilarIdea[];
  /** Take an idea you added back off the map; rejects with the reason it stays. */
  onRemove?: (id: string) => Promise<void>;
}

/** Whether they like the rest of the panel unfolded. */
const MORE_KEY = "lumen.ideaMore";

/** What matters about one idea, and under "More" everything else the graph knows. */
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
  onRemove,
  similar = [],
}) => {
  const [detail, setDetail] = useState<ConceptDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [takenOff, setTakenOff] = useState<{ id: string; idea: string } | null>(null);
  const [more, setMore] = useState(() => !!localStorage.getItem(MORE_KEY));

  const liveMastery = analysis.byId.get(conceptId)?.mastery;
  const mixUps = analysis.byId.get(conceptId)?.unresolved_misconception_count;
  const inPreview = !isTauriRuntime();
  const knownLive = React.useRef(false);
  knownLive.current = analysis.byId.has(conceptId);
  const lastId = React.useRef<string | null>(null);
  useEffect(() => {
    let live = true;
    // Clear only when switching concepts; a mastery change refetches in place.
    if (lastId.current !== conceptId) setDetail(null);
    lastId.current = conceptId;
    setError(null);
    api
      .getConceptDetail(conceptId)
      .then((d) => live && setDetail(d))
      .catch((e) => {
        // In the preview, an idea added since the demo data was built (from a
        // note) has no stored detail; the live graph below covers it.
        if (live && !(inPreview && knownLive.current)) setError(String(e));
      });
    return () => {
      live = false;
    };
  }, [conceptId, liveMastery, mixUps]);

  const derived = useMemo(() => {
    const up = walk(analysis, conceptId, "up");
    const down = walk(analysis, conceptId, "down");
    const sim = simulate(analysis, conceptId);
    const weak = weakestLink(analysis, conceptId);
    return { up, down, sim, weak };
  }, [analysis, conceptId]);

  // The graph is the live source for mastery; the detail fetch may lag behind it.
  const liveC = analysis.byId.get(conceptId);
  const c = detail
    ? liveC
      ? { ...detail.concept, mastery: liveC.mastery, learned: liveC.learned, due_for_review: liveC.due_for_review }
      : detail.concept
    : liveC ?? null;
  const open = detail?.misconceptions.filter((m) => !m.resolved) ?? [];
  const prereqs = (analysis.prereqs.get(conceptId) ?? []).map((id) => analysis.byId.get(id)!).filter(Boolean);
  const unlocks = (analysis.unlocks.get(conceptId) ?? []).map((id) => analysis.byId.get(id)!).filter(Boolean);
  const ready = analysis.frontier.has(conceptId);
  const readyIfMastered = new Set(derived.sim.newlyReady);

  // Compared with the last answer: forgetting since then is not overconfidence.
  const calibration = c
    ? c.confidence - wasLearned(c) > 0.2
      ? "You feel surer than your answers show."
      : wasLearned(c) - c.confidence > 0.2
        ? "You understand this better than you think."
        : ""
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
              {calibration && <p className="gauge-sub">{calibration}</p>}
              {fadedNote(c) && <p className="gauge-sub">{fadedNote(c)}</p>}
            </div>
          </div>

          <div className="pills">
            {ready && <span className="pill pill-ready">Ready to learn</span>}
            {!ready && c.mastery < LIT && analysis.nearlyReady.has(c.id) && (
              <span className="pill pill-near">Nearly ready</span>
            )}
            {c.due_for_review && <span className="pill pill-due">Fading · review due</span>}
            {c.mastery >= 0.85 && <span className="pill pill-lit">Mastered</span>}
          </div>

          <p className="inspector-desc">{c.description}</p>

          {open.map((m) => (
            <MixUp
              key={m.id}
              id={m.id}
              statement={m.statement}
              above={derived.down.size}
              onDisputed={() => setTakenOff({ id: m.id, idea: c.id })}
            />
          ))}
          {takenOff?.idea === c.id && (
            <p className="mix-up-gone" role="status">
              Taken off your map. The tutor will take your word for it.{" "}
              <button type="button" className="link-btn" onClick={() => void api.disputeMixUp(takenOff.id, false).then(() => setTakenOff(null))}>
                Put it back
              </button>
            </p>
          )}

          <button type="button" className="btn btn-primary inspector-teach" disabled={!canTeach} onClick={() => onTeach(c.id, c.name)}>
            Teach me {c.name}
          </button>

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
          {!detail && !error && (
            <div className="inspector-loading" aria-label="Reading the graph">
              <span className="skel" />
              <span className="skel skel-md" />
            </div>
          )}

          <TryIt conceptId={c.id} />

          <details
            className="inspector-more"
            open={more}
            onToggle={(e) => {
              const open = e.currentTarget.open;
              setMore(open);
              localStorage.setItem(MORE_KEY, open ? "1" : "");
            }}
          >
            <summary>More about this idea</summary>
            <div className="inspector-actions-row inspector-actions">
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

          {detail?.history && detail.history.length > 0 && <MasteryTrail points={detail.history} />}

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

          {similar.length > 0 && (
            <div className="inspector-group">
              <h3>Close in meaning, not linked yet</h3>
              <div className="chips">
                {similar.map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    className="chip chip-similar"
                    onClick={() => onSelect(s.id)}
                    title={s.hops === null ? "Not connected on your map" : `${s.hops} links away on your map`}
                  >
                    {s.name}
                    <span className="chip-note">{s.subject}</span>
                  </button>
                ))}
              </div>
              <p className="inspector-hint">These mean something similar, but nothing on your map links them yet.</p>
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
                        You said <q>{ch.answer_given}</q>
                        {ch.via && ` in ${ch.via}`} · {fmtDate(ch.at)}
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
          </details>

          {c.learner_added && onRemove && (
            <RemoveIdea
              key={c.id}
              name={c.name}
              heldBy={(analysis.unlocks.get(c.id) ?? []).map((id) => analysis.byId.get(id)?.name ?? id)}
              onRemove={() => onRemove(c.id)}
            />
          )}
        </div>
      )}
    </aside>
  );
};

/** One belief Lumen thinks the learner holds: what it came from, and a way to say no. */
const MixUp: React.FC<{ id: string; statement: string; above: number; onDisputed: () => void }> = ({ id, statement, above, onDisputed }) => {
  const [why, setWhy] = useState<Awaited<ReturnType<typeof api.mixUpReason>> | null>(null);
  const [error, setError] = useState<string | null>(null);
  const attempt = (action: Promise<void>) => {
    setError(null);
    action.catch((e) => setError(String(e)));
  };
  return (
    <div className="shadow-note">
      <p className="shadow-note-head">The mix-up</p>
      <p className="shadow-note-body">
        <MathText text={statement} />
      </p>
      {above > 0 && (
        <p className="shadow-note-reach">
          {above} other {above === 1 ? "idea rests" : "ideas rest"} on this one.
        </p>
      )}
      {why && (
        <div className="mix-up-why">
          {why.asked && (
            <p>
              Asked: <MathText text={why.asked} />
            </p>
          )}
          <p>
            {why.said ? (
              <>
                You said: <q>{why.said}</q>
                {why.via && ` in ${why.via}`}, {fmtDate(why.at)}
              </>
            ) : (
              `Recorded in a lesson on ${fmtDate(why.at)}, before Lumen kept the words it came from.`
            )}
          </p>
        </div>
      )}
      {isTauriRuntime() && (
        <div className="mix-up-do">
          <button type="button" className="link-btn" aria-expanded={!!why} onClick={() => (why ? setWhy(null) : attempt(api.mixUpReason(id).then(setWhy)))}>
            {why ? "Hide" : "Why does Lumen think this?"}
          </button>
          <button type="button" className="link-btn" onClick={() => attempt(api.disputeMixUp(id, true).then(onDisputed))}>
            That's not what I think
          </button>
        </div>
      )}
      {error && (
        <p className="shadow-note-reach" role="alert">
          {error}
        </p>
      )}
    </div>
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

const subjectName = subjectLabel;
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
function fmtDate(iso: string) {
  const d = new Date(iso);
  return isNaN(d.getTime()) ? iso : d.toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

/** How this idea's mastery has moved: a line through every recorded change. */
const MasteryTrail: React.FC<{ points: MasteryPoint[] }> = ({ points }) => {
  const W = 260;
  const H = 46;
  const start = Math.max(0, Math.min(1, points[0].mastery - points[0].delta));
  const vals = [start, ...points.map((p) => p.mastery)];
  // Zoom to the range the idea has actually moved through, so small steps show.
  const lo = Math.max(0, Math.min(...vals) - 0.08);
  const hi = Math.min(1, Math.max(...vals) + 0.08);
  const y = (v: number) => H - 6 - ((v - lo) / Math.max(0.05, hi - lo)) * (H - 12);
  const xs = vals.map((_, i) => 6 + (i / Math.max(1, vals.length - 1)) * (W - 12));
  const ys = vals.map(y);
  const d = xs.map((x, i) => `${i ? "L" : "M"}${x.toFixed(1)},${ys[i].toFixed(1)}`).join(" ");
  const last = points[points.length - 1];
  const first = new Date(points[0].at);
  const label = (src: string) => (src === "review" ? "review" : src === "tutor" ? "tutor" : "check");
  return (
    <figure className="trail" aria-label={`Mastery over ${points.length} changes`}>
      <svg viewBox={`0 0 ${W} ${H}`} aria-hidden="true">
        {LIT > lo && LIT < hi && <line x1="0" x2={W} y1={y(LIT)} y2={y(LIT)} className="trail-lit" />}
        <path d={d} className="trail-line" style={{ stroke: masteryColor(last.mastery) }} />
        {points.map((p, i) => (
          <circle
            key={i}
            cx={xs[i + 1]}
            cy={ys[i + 1]}
            r={2.6}
            className={`trail-dot is-${label(p.source)}`}
            style={{ fill: masteryColor(p.mastery) }}
          >
            <title>
              {`${Math.round(p.mastery * 100)}% (${p.delta >= 0 ? "+" : ""}${Math.round(p.delta * 100)}) · ${label(p.source)} · ${new Date(p.at).toLocaleDateString()}`}
            </title>
          </circle>
        ))}
      </svg>
      <figcaption>
        {points.length} change{points.length > 1 ? "s" : ""} since {first.toLocaleDateString([], { day: "numeric", month: "short" })}
        {" · "}
        {Math.round(start * 100)}% → {Math.round(last.mastery * 100)}%
      </figcaption>
    </figure>
  );
};

/**
 * An idea you added from your notes is yours to take back, as long as nothing
 * rests on it yet. Two steps, because its checks and history go with it.
 */
const RemoveIdea: React.FC<{ name: string; heldBy: string[]; onRemove: () => Promise<void> }> = ({
  name,
  heldBy,
  onRemove,
}) => {
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  if (heldBy.length) {
    return (
      <p className="insp-yours">
        You added this from your notes. {heldBy.join(", ")} {heldBy.length === 1 ? "rests" : "rest"} on it now, so it
        stays.
      </p>
    );
  }
  return (
    <div className="insp-yours">
      {asking ? (
        <>
          <span>Remove {name} and what you've done with it?</span>
          <button
            key="confirm"
            type="button"
            className="link-btn is-danger"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              setErr(null);
              try {
                await onRemove();
              } catch (e) {
                setErr(String(e instanceof Error ? e.message : e));
                setBusy(false);
              }
            }}
          >
            Remove
          </button>
          <button type="button" className="link-btn" onClick={() => setAsking(false)} disabled={busy}>
            Keep it
          </button>
        </>
      ) : (
        <>
          <span>You added this from your notes.</span>
          <button key="ask" type="button" className="link-btn" onClick={() => setAsking(true)}>
            Remove from map
          </button>
        </>
      )}
      {err && <span className="insp-yours-err" role="alert">{err}</span>}
    </div>
  );
};

/** Simulations that cover this idea, opened right here to play with. */
export const TryIt: React.FC<{ conceptId: string }> = ({ conceptId }) => {
  const [open, setOpen] = React.useState<string | null>(null);
  React.useEffect(() => setOpen(null), [conceptId]);
  const sims = allManifests.filter((m) => m.concepts.includes(conceptId));
  if (sims.length === 0) return null;
  return (
    <div className="inspector-group">
      <h3>Try it</h3>
      {sims.map((m) => (
        <div key={m.id}>
          <button type="button" className={`btn ${open === m.id ? "is-on" : ""}`} onClick={() => setOpen(open === m.id ? null : m.id)}>
            <FlaskConical size={15} /> {m.title}
          </button>
          {open === m.id && <EmbeddedInstrument id={m.id} />}
        </div>
      ))}
    </div>
  );
};

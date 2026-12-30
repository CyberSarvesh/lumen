// Find my starting sky: a few questions beside a dark sky, which lights as you
// answer. No marks: the stars say it.
import React, { useEffect, useMemo, useState } from "react";
import { ArrowRight, ImageDown, X } from "lucide-react";
import type { FullGraphResponse } from "../types/lumen";
import type { Growth } from "../lib/growth";
import { analyse, LIT } from "../lib/graphMath";
import { layoutConcepts, masteryColor } from "../lib/light";
import { RichMarkdown } from "../lib/markdown";
import { darkMap, FIRST, HOW_MANY, levelsFrom, mixUpsIn, nextQuestion, summary, type Level, type Placed } from "../lib/placement";
import { SUBJECTS } from "../lib/subjects";
import { ShareSky } from "./ShareSky";
import { SubjectIcon } from "./SubjectIcon";

/** The whole map, small: what has been lit so far. */
const LittleSky: React.FC<{ graph: FullGraphResponse; levels: Level[]; shadows: Set<string>; named?: string }> = ({ graph, levels, shadows, named }) => {
  const placed = useMemo(() => layoutConcepts(graph.concepts, graph.edges), [graph]);
  const at = new Map(levels.map((l) => [l.id, l.mastery]));
  return (
    <svg className="little-sky" viewBox="-1.12 -1.12 2.24 2.24" role="img" aria-label={`${[...at.values()].filter((m) => m >= LIT).length} ideas lit so far`}>
      {graph.edges.map((e) => {
        const [a, b] = [placed.byId.get(e.source), placed.byId.get(e.target)];
        const lit = Math.min(at.get(e.source) ?? 0, at.get(e.target) ?? 0);
        return a && b && e.edge_type === "PREREQUISITE_OF" ? (
          <line key={e.id} x1={a.x} y1={a.y} x2={b.x} y2={b.y} style={{ stroke: lit > 0.2 ? masteryColor(lit) : undefined, opacity: 0.12 + lit * 0.6 }} />
        ) : null;
      })}
      {placed.nodes.map((n) => {
        const m = at.get(n.concept.id) ?? 0;
        const r = 0.013 + 0.012 * n.concept.importance;
        // From the outside in, so light runs down from what was answered.
        const delay = named ? "0ms" : `${(placed.maxDepth - n.depth) * 70}ms`;
        return (
          <g key={n.concept.id} style={{ transitionDelay: delay }}>
            <circle cx={n.x} cy={n.y} r={r * 3.4} className="little-glow" style={{ fill: masteryColor(m), opacity: m > 0.2 ? m * 0.32 : 0, transitionDelay: delay }} />
            <circle cx={n.x} cy={n.y} r={r} style={{ fill: masteryColor(m), opacity: 0.45 + m * 0.55, transitionDelay: delay }} />
            {named === n.concept.id && (
              <text className="little-name" x={n.x} y={n.y - 0.075} textAnchor="middle">
                {n.concept.name}
              </text>
            )}
            {shadows.has(n.concept.id) && <circle cx={n.x} cy={n.y} r={r * 2.1} className="little-shadow" />}
          </g>
        );
      })}
    </svg>
  );
};

export const FindSky: React.FC<{
  /** Every idea there is, with nothing learned. */
  graph: FullGraphResponse;
  /** There is one from before, and this will take its place. */
  replaces?: boolean;
  /** One question at once, with nothing to choose first; the rest only if they want it. */
  quick?: boolean;
  onDone: (levels: Level[], answers: Placed[]) => Promise<void>;
  onClose: () => void;
}> = ({ graph, replaces, quick, onDone, onClose }) => {
  const a = useMemo(() => analyse(graph.concepts, graph.edges), [graph]);
  const [subjects, setSubjects] = useState<string[]>(SUBJECTS.map((s) => s.id));
  const [begun, setBegun] = useState(!!quick);
  /** After the one question: stop for a look, go on with the others, or be done. */
  const [after, setAfter] = useState<"look" | "more" | "done">(quick ? "look" : "more");
  const [so, setSo] = useState<Placed[]>([]);
  const [picked, setPicked] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  /** The sky they found, as a picture to keep or send. */
  const [sharing, setSharing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (sharing) return; // Escape is the picture's while it is open.
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || busy) return;
      e.preventDefault();
      e.stopPropagation();
      onClose();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [busy, sharing, onClose]);

  const levels = useMemo(() => levelsFrom(a, so), [a, so]);
  const mixUps = useMemo(() => mixUpsIn(so), [so]);
  const first = quick && a.byId.has(FIRST.question.idea) ? FIRST : null;
  const pausing = !!first && so.length === 1 && after === "look";
  const question = !begun || after === "done" ? null : first && so.length === 0 ? first.question : nextQuestion(a, so, subjects);
  const name = (id: string) => a.byId.get(id)?.name ?? id;
  const say = (said: string | null, sure: boolean) => {
    setSo((s) => [...s, { question: question!, said, sure }]);
    setPicked(null);
  };

  const got = pausing ? (so[0].said === null ? "unsure" : so[0].said !== first!.question.answer ? "wrong" : so[0].sure ? "right" : "guessed") : null;

  return (
    <>
    <div className="find-sky" role="dialog" aria-modal="true" aria-labelledby="find-sky-title">
      <button type="button" className="icon-btn find-sky-close" onClick={onClose} disabled={busy} aria-label="Close">
        <X size={18} />
      </button>
      <LittleSky graph={graph} levels={levels} shadows={new Set(mixUps.map((q) => q.idea))} named={pausing ? first!.question.idea : undefined} />
      <div className="find-sky-side">
        {!begun ? (
          <>
            <h2 id="find-sky-title">Find your starting sky</h2>
            <p>Up to {HOW_MANY} short questions. Each star you light shows Lumen where to begin with you. Nothing is marked, and "not sure" is a good answer.</p>
            <p className="find-sky-label">What are you interested in?</p>
            <div className="find-sky-subjects" role="group" aria-label="Subjects">
              {SUBJECTS.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  aria-pressed={subjects.includes(s.id)}
                  onClick={() => setSubjects((x) => (x.includes(s.id) ? x.filter((y) => y !== s.id) : [...x, s.id]))}
                >
                  <SubjectIcon subject={s.id} /> {s.label}
                </button>
              ))}
            </div>
            <button type="button" className="btn btn-primary" disabled={subjects.length === 0} onClick={() => setBegun(true)}>
              Start
            </button>
          </>
        ) : pausing ? (
          <div className="find-sky-question">
            <h2 id="find-sky-title">{got === "right" ? "Your first star" : got === "guessed" ? "A first glimmer" : "A star to light"}</h2>
            <RichMarkdown content={first![got!]} />
            <p>Seven more like that show Lumen the rest of your sky.</p>
            <div className="find-sky-do">
              <button type="button" className="btn btn-primary" autoFocus onClick={() => setAfter("more")}>
                Go on
              </button>
              <button type="button" className="btn" onClick={() => setAfter("done")}>
                That's enough for now
              </button>
            </div>
          </div>
        ) : question ? (
          <div key={question.idea} className="find-sky-question">
            <p className="find-sky-label">
              {first && so.length === 0 ? "One question, to light your first star" : `Question ${so.length + 1} of up to ${HOW_MANY}`}
            </p>
            <div className="find-sky-prompt" id="find-sky-title">
              <RichMarkdown content={question.prompt} />
            </div>
            <div className="find-sky-options" role="group" aria-labelledby="find-sky-title">
              {question.options.map((o) => (
                <button key={o} type="button" aria-pressed={picked === o} onClick={() => setPicked(o)}>
                  <RichMarkdown content={o} />
                </button>
              ))}
            </div>
            <div className="find-sky-do">
              {picked ? (
                <>
                  <button type="button" className="btn btn-primary" onClick={() => say(picked, true)}>
                    I'm sure
                  </button>
                  <button type="button" className="btn" onClick={() => say(picked, false)}>
                    It's a guess
                  </button>
                </>
              ) : (
                <button type="button" className="btn" onClick={() => say(null, false)}>
                  Not sure
                </button>
              )}
            </div>
          </div>
        ) : (
          <Found
            graph={graph}
            levels={levels}
            mixUps={mixUps.map((q) => name(q.idea))}
            look={so.filter((p) => p.said !== p.question.answer && !mixUps.includes(p.question)).map((p) => name(p.question.idea))}
            replaces={replaces}
            busy={busy}
            error={error}
            onShare={() => setSharing(true)}
            onShow={() => {
              setBusy(true);
              setError(null);
              onDone(levels, so).catch((e) => {
                setError(String(e));
                setBusy(false);
              });
            }}
          />
        )}
      </div>
    </div>
    {sharing && <ShareSky graph={darkMap(graph, levels)} growth={NO_GROWTH} subject={null} onClose={() => setSharing(false)} />}
    </>
  );
};

/** Found just now: there is nothing to play back yet. */
const NO_GROWTH: Growth = { start: new Map(), steps: [] };
const list = (names: string[]) => (names.length < 2 ? (names[0] ?? "") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`);

const Found: React.FC<{ graph: FullGraphResponse; levels: Level[]; mixUps: string[]; look: string[]; replaces?: boolean; busy: boolean; error: string | null; onShow: () => void; onShare: () => void }> = ({
  graph,
  levels,
  mixUps,
  look,
  replaces,
  busy,
  error,
  onShow,
  onShare,
}) => {
  const { lit, of, ready } = useMemo(() => summary(darkMap(graph), levels), [graph, levels]);
  return (
    <>
      <h2 id="find-sky-title">{lit === 0 ? "A clear, dark sky" : `${lit} of ${of} ideas ${lit === 1 ? "is" : "are"} lit`}</h2>
      <p>
        {lit === 0
          ? "Every star here is one you can light. That's a fine place to begin."
          : lit === 1
            ? "It's a start, and every lesson lights more. Lumen will correct anything this got wrong."
            : "Knowing one idea says a lot about the ones beneath it, so those are lit too. Your lessons will correct anything this got wrong."}
      </p>
      {mixUps.length > 0 && (
        <p className="find-sky-mix">
          Lumen saw a mix-up on {list(mixUps)}. It's marked in violet, and it's the best place to start.
        </p>
      )}
      {look.length > 0 && <p>Worth another look: {list(look)}.</p>}
      {ready.length > 0 && <p>Ready to learn next: {list(ready)}.</p>}
      {replaces && <p>This takes the place of the sky you found before.</p>}
      {error && (
        <p className="start-warn" role="alert">
          {error}
        </p>
      )}
      <div className="find-sky-do">
        <button type="button" className="btn btn-primary" autoFocus disabled={busy} onClick={onShow}>
          Show me my sky <ArrowRight size={15} aria-hidden="true" />
        </button>
        {lit > 0 && (
          <button type="button" className="btn" disabled={busy} onClick={onShare}>
            <ImageDown size={15} aria-hidden="true" /> Share my sky
          </button>
        )}
      </div>
    </>
  );
};

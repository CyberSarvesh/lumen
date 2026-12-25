// The lesson's live connection to the map: a tiny constellation around the idea
// being taught (what it rests on, what it opens), and the road to the goal as a
// bar that fills with light as each step is understood. When a check changes
// mastery, the idea re-ignites here, in front of you.
import React, { useEffect, useMemo, useRef, useState } from "react";
import { ArrowRight } from "lucide-react";
import type { ConceptNode, LearningPathResponse } from "../types/lumen";
import { masteryColor, masteryWord } from "../lib/light";
import { relationTo, type Analysis } from "../lib/graphMath";

const READY = 0.6;

interface LessonStripProps {
  focus: ConceptNode | null;
  path: LearningPathResponse | null;
  analysis: Analysis;
  onOpenConcept: (id: string) => void;
  onTeach: (name: string) => void;
  canTeach: boolean;
  /** An idea pointed at in the lesson text: pulse it here and say where it sits. */
  pointed?: string | null;
  /** Extra content on the right (calibration). */
  children?: React.ReactNode;
}

export const LessonStrip: React.FC<LessonStripProps> = ({
  focus,
  path,
  analysis,
  onOpenConcept,
  onTeach,
  canTeach,
  pointed = null,
  children,
}) => {
  const [hover, setHover] = useState<string | null>(null);
  const live = (id: string) => analysis.byId.get(id);

  const steps = useMemo(() => {
    if (!path) return [];
    const ordered = [...path.steps].sort((a, b) => b.distance - a.distance || a.mastery - b.mastery);
    return [
      ...ordered.map((s) => ({ id: s.id, name: s.name, mastery: live(s.id)?.mastery ?? s.mastery, goal: false })),
      { id: path.target_id, name: path.target_name, mastery: live(path.target_id)?.mastery ?? path.target_mastery, goal: true },
    ];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [path, analysis]);

  if (!focus && !path) return null;
  const lit = steps.filter((s) => s.mastery >= READY).length;
  const next = steps.find((s) => s.mastery < READY);
  const shownId = hover ?? pointed;
  const hovered = shownId ? live(shownId) : null;
  const where = hovered && !hover ? relationTo(analysis, focus?.id ?? null, hovered.id, steps.filter((s) => !s.goal).map((s) => s.id)) : "";

  return (
    <div className="strip" role="region" aria-label="Where this lesson sits on your map">
      {focus && (
        <EgoMap focus={live(focus.id) ?? focus} analysis={analysis} onHover={setHover} onOpen={onOpenConcept} pointed={pointed} />
      )}

      <div className="strip-path">
        <p className="strip-line">
          {hovered ? (
            <>
              <strong>{hovered.name}</strong> · {Math.round(hovered.mastery * 100)}% {masteryWord(hovered.mastery)}
              <span className="strip-hint"> · {where || "click to open on the map"}</span>
            </>
          ) : path ? (
            <>
              The way to <strong>{path.target_name}</strong>
              <span className="strip-count">
                {lit} of {steps.length} lit
              </span>
            </>
          ) : (
            <>
              <strong>{focus!.name}</strong> on your map
            </>
          )}
        </p>
        {steps.length > 0 && (
          <ol className="strip-bar" aria-label={`${lit} of ${steps.length} steps understood`}>
            {steps.map((s) => (
              <li
                key={s.id}
                className={`${s.mastery >= READY ? "is-lit" : ""} ${s.id === next?.id ? "is-next" : ""} ${s.goal ? "is-goal" : ""} ${s.id === pointed ? "is-pointed" : ""}`}
                style={{ ["--c" as string]: masteryColor(s.mastery), ["--m" as string]: Math.max(0.08, s.mastery) }}
              >
                <button
                  type="button"
                  aria-label={`${s.name}, ${Math.round(s.mastery * 100)}%`}
                  onMouseEnter={() => setHover(s.id)}
                  onMouseLeave={() => setHover(null)}
                  onFocus={() => setHover(s.id)}
                  onBlur={() => setHover(null)}
                  onClick={() => onOpenConcept(s.id)}
                >
                  <span key={s.mastery} className="strip-fill" />
                </button>
              </li>
            ))}
          </ol>
        )}
        {next && canTeach && next.id !== focus?.id && (
          <button type="button" className="strip-next" onClick={() => onTeach(next.name)}>
            Next: {next.name} <ArrowRight size={13} />
          </button>
        )}
      </div>
      {children}
    </div>
  );
};

/** The idea, the ideas it rests on (left) and the ideas it opens (right). */
export const EgoMap: React.FC<{
  focus: ConceptNode;
  analysis: Analysis;
  onHover?: (id: string | null) => void;
  onOpen: (id: string) => void;
  pointed?: string | null;
}> = ({ focus, analysis, onHover, onOpen, pointed = null }) => {
  const W = 236,
    H = 72;
  // When the idea brightens (a check went well), light runs from it along each
  // edge to the ideas it opens, and they catch it as it arrives.
  const prev = useRef<{ id: string; m: number } | null>(null);
  const [spread, setSpread] = useState(0);
  useEffect(() => {
    const p = prev.current;
    if (p && p.id === focus.id && focus.mastery > p.m + 0.004) setSpread(Date.now());
    prev.current = { id: focus.id, m: focus.mastery };
  }, [focus.id, focus.mastery]);
  const pick = (ids: string[]) =>
    ids
      .map((id) => analysis.byId.get(id))
      .filter((c): c is ConceptNode => !!c)
      .sort((a, b) => b.importance - a.importance)
      .slice(0, 4);
  const left = pick(analysis.prereqs.get(focus.id) ?? []);
  const right = pick(analysis.unlocks.get(focus.id) ?? []);
  const col = (list: ConceptNode[], x: number) =>
    list.map((c, i) => ({ c, x, y: list.length === 1 ? H / 2 : 12 + (i * (H - 24)) / (list.length - 1) }));
  const L = col(left, 26);
  const R = col(right, W - 26);
  const F = { x: W / 2, y: H / 2 };
  const r = (c: ConceptNode) => 3 + c.importance * 3;

  const node = (c: ConceptNode, x: number, y: number, big = false) => (
    <g
      key={c.id}
      className={`ego-node ${big ? "is-focus" : ""} ${c.id === pointed ? "is-pointed" : ""}`}
      transform={`translate(${x} ${y})`}
      onMouseEnter={() => onHover?.(c.id)}
      onMouseLeave={() => onHover?.(null)}
      onClick={() => onOpen(c.id)}
      role="button"
      aria-label={`${c.name}, ${Math.round(c.mastery * 100)}%`}
    >
      <circle r={(big ? 16 : 9) + c.mastery * 6} className="ego-glow" fill={masteryColor(c.mastery)} opacity={0.12 + c.mastery * 0.3} />
      {/* keyed on mastery: a change re-runs the ignite animation */}
      <circle key={c.mastery} r={big ? 7 : r(c)} className="ego-core" fill={masteryColor(c.mastery)} />
      {big && <circle r={11} className="ego-ring" />}
      {c.id === pointed && <circle r={big ? 13 : 8} className="ego-point" stroke={masteryColor(c.mastery)} />}
      <title>{`${c.name} · ${Math.round(c.mastery * 100)}%`}</title>
    </g>
  );

  return (
    <svg className="ego" width={W} height={H} viewBox={`0 0 ${W} ${H}`} aria-label={`${focus.name} and its neighbours`}>
      {L.map(({ c, x, y }) => (
        <path
          key={`l-${c.id}`}
          d={`M${x},${y} C${x + 40},${y} ${F.x - 40},${F.y} ${F.x},${F.y}`}
          className="ego-edge"
          stroke={masteryColor(c.mastery)}
          style={{ opacity: 0.25 + c.mastery * 0.6 }}
        />
      ))}
      {R.map(({ c, x, y }) => (
        <path
          key={`r-${c.id}`}
          d={`M${F.x},${F.y} C${F.x + 40},${F.y} ${x - 40},${y} ${x},${y}`}
          className="ego-edge is-out"
          stroke={masteryColor(focus.mastery)}
          style={{ opacity: 0.2 + focus.mastery * 0.5 }}
        />
      ))}
      {spread > 0 &&
        R.map(({ c, x, y }, i) => (
          <path
            key={`s-${c.id}-${spread}`}
            d={`M${F.x},${F.y} C${F.x + 40},${F.y} ${x - 40},${y} ${x},${y}`}
            className="ego-spread"
            pathLength={1}
            stroke={masteryColor(focus.mastery)}
            style={{ animationDelay: `${i * 90}ms`, color: masteryColor(focus.mastery) }}
          />
        ))}
      {L.map(({ c, x, y }) => node(c, x, y))}
      {R.map(({ c, x, y }, i) => (
        <g key={`${c.id}-${spread}`} className={spread ? "ego-reached" : ""} style={{ animationDelay: `${620 + i * 90}ms` }}>
          {node(c, x, y)}
        </g>
      ))}
      {node(focus, F.x, F.y, true)}
    </svg>
  );
};

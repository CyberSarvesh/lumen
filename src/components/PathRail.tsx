import React, { useState } from "react";
import { Check, ChevronDown, Plus, Trash2 } from "lucide-react";
import type { LessonSummary } from "../lib/tauri";
import { allManifests } from "@components/index";
import type { ComponentManifest } from "@components/types";
import { instrumentMenu, type Topic } from "../lib/instruments";
import type { LearningPathResponse } from "../types/lumen";
import { masteryColor } from "../lib/light";
import { groupByDay } from "../lib/lessonDays";
import { SubjectIcon } from "./SubjectIcon";

interface PathRailProps {
  path: LearningPathResponse | null;
  focusId: string | null;
  /** What the lesson is about, so the instruments that suit it come first. */
  topic: Topic | null;
  instrumentAnchors: Record<string, string>;
  onOpenInstrument: (componentId: string) => void;
  onTeach: (name: string) => void;
  canTeach: boolean;
  /** Live mastery from the map; the path itself is a snapshot from when it was fetched. */
  liveMastery?: (id: string) => number | undefined;
  /** Saved lessons, newest first (desktop only). */
  lessons?: LessonSummary[];
  lessonId?: string | null;
  busy?: boolean;
  onOpenLesson?: (id: string) => void;
  onDeleteLesson?: (id: string) => void;
}

const READY = 0.6; // the same threshold the graph uses for "unmastered"

/**
 * The route to the current goal, foundations first. The light runs down the
 * line as far as you understand it; the first dim idea is where to work next.
 */
export const PathRail: React.FC<PathRailProps> = ({
  path,
  focusId,
  topic,
  instrumentAnchors,
  onOpenInstrument,
  onTeach,
  canTeach,
  liveMastery,
  lessons,
  lessonId,
  busy,
  onOpenLesson,
  onDeleteLesson,
}) => {
  // Deleting takes a second press on the same lesson.
  const [doomed, setDoomed] = useState<string | null>(null);
  const [showMore, setShowMore] = useState(false);
  const { shown, more } = instrumentMenu(allManifests, topic, (id) => id in instrumentAnchors);
  const instrument = (manifest: ComponentManifest) => {
    const open = manifest.id in instrumentAnchors;
    return (
      <li key={manifest.id}>
        <button
          type="button"
          className={`instrument-link ${open ? "is-open" : ""}`}
          title={manifest.description}
          aria-label={open ? `${manifest.title}, in the lesson: go to it` : `Add ${manifest.title} to the lesson`}
          onClick={() => onOpenInstrument(manifest.id)}
        >
          <SubjectIcon subject={manifest.subject} />
          <span>{manifest.title}</span>
          {open ? <Check size={15} aria-hidden="true" /> : <Plus size={15} aria-hidden="true" />}
        </button>
      </li>
    );
  };
  const steps = path
    ? [...path.steps]
        .map((s) => ({ ...s, mastery: liveMastery?.(s.id) ?? s.mastery }))
        .sort((a, b) => b.distance - a.distance || a.mastery - b.mastery)
    : [];
  const targetMastery = path ? (liveMastery?.(path.target_id) ?? path.target_mastery) : 0;
  const next = steps.find((s) => s.mastery < READY);

  return (
    <aside className="rail-right" aria-label="Lessons, path and instruments">
      {lessons && (
        <section>
          <h2 className="rail-title">Lessons</h2>
          {lessons.length === 0 && <p className="rail-note">Each topic you ask about gets its own lesson, kept here.</p>}
          <div className="lesson-list">
            {groupByDay(lessons).map((group) => (
              <React.Fragment key={group.label}>
                <h3 className="lesson-day">{group.label}</h3>
                <ul>
                  {group.lessons.map((l) => (
                    <li key={l.session_id} className={l.session_id === lessonId ? "is-open" : ""}>
                      <button
                        type="button"
                        className="lesson-item"
                        aria-current={l.session_id === lessonId}
                        disabled={busy && l.session_id !== lessonId}
                        onClick={() => onOpenLesson?.(l.session_id)}
                      >
                        <span>{l.title}</span>
                        {(group.label === "This week" || group.label === "Earlier") && (
                          <time dateTime={l.started_at}>
                            {new Date(l.started_at).toLocaleDateString(undefined, { day: "numeric", month: "short" })}
                          </time>
                        )}
                      </button>
                      <button
                        type="button"
                        className={`lesson-bin ${doomed === l.session_id ? "is-asking" : ""}`}
                        disabled={busy}
                        onClick={() => {
                          if (doomed !== l.session_id) return setDoomed(l.session_id);
                          setDoomed(null);
                          onDeleteLesson?.(l.session_id);
                        }}
                        onBlur={() => setDoomed(null)}
                        aria-label={doomed === l.session_id ? `Confirm deleting ${l.title}` : `Delete ${l.title}`}
                      >
                        {doomed === l.session_id ? "Delete?" : <Trash2 size={13} />}
                      </button>
                    </li>
                  ))}
                </ul>
              </React.Fragment>
            ))}
          </div>
        </section>
      )}
      <section>
        <h2 className="rail-title">
          {path ? "Step by step" : "No path yet"}
        </h2>
        {!path && (
          <p className="rail-note">
            Pick a goal on your map, or ask for one, and the ideas it rests on will line up here.
          </p>
        )}
        {path && (
          <ol className="path">
            {steps.map((s) => (
              <li
                key={s.id}
                className={`path-step ${s.mastery >= READY ? "is-lit" : ""} ${
                  s.id === next?.id ? "is-next" : ""
                }`}
              >
                <span className="path-dot" style={{ background: masteryColor(s.mastery), color: masteryColor(s.mastery) }} />
                <span className="path-name">{s.name}</span>
                <span className="path-pct">{Math.round(s.mastery * 100)}%</span>
                {s.unresolved_misconceptions.length > 0 && (
                  <span className="path-shadow">{s.unresolved_misconceptions.length > 1 ? `${s.unresolved_misconceptions.length} misconceptions` : "a misconception"} in the way</span>
                )}
                {s.id === next?.id && canTeach && (
                  <button type="button" className="link-btn" onClick={() => onTeach(s.name)}>
                    Work on this next
                  </button>
                )}
              </li>
            ))}
            <li className={`path-step path-goal ${path.target_id === focusId ? "is-focus" : ""}`}>
              <span className="path-dot" style={{ background: masteryColor(targetMastery), color: masteryColor(targetMastery) }} />
              <span className="path-name">{path.target_name}</span>
              <span className="path-pct">{Math.round(targetMastery * 100)}%</span>
            </li>
          </ol>
        )}
      </section>

      <section>
        <h2 className="rail-title">Instruments</h2>
        {shown.length === 0 && <p className="rail-note">None was made for this topic. Ask the tutor to draw one for you.</p>}
        <ul className="instruments">
          {shown.map(instrument)}
          {showMore && more.map(instrument)}
          {more.length > 0 && (
            <li>
              <button type="button" className={`instrument-more ${showMore ? "is-open" : ""}`} aria-expanded={showMore} onClick={() => setShowMore((s) => !s)}>
                <ChevronDown size={15} aria-hidden="true" />
                {showMore ? "Show fewer" : `${more.length} for other topics`}
              </button>
            </li>
          )}
        </ul>
      </section>
    </aside>
  );
};

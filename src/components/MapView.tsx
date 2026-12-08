import React, { useEffect, useMemo, useState } from "react";
import { X } from "lucide-react";
import type {
  ConceptDetail,
  FullGraphResponse,
  LearningPathResponse,
  StartupRecall,
} from "../types/lumen";
import { api } from "../lib/tauri";
import { masteryColor, masteryWord } from "../lib/light";
import { SkyCanvas, type Shadow } from "./SkyCanvas";
import { Composer } from "./Composer";

interface MapViewProps {
  graph: FullGraphResponse;
  recall: StartupRecall | null;
  path: LearningPathResponse | null;
  onShowPath: (conceptId: string) => void;
  onClearPath: () => void;
  onTeach: (conceptId: string, name: string) => void;
  onSend: (text: string) => void;
  flashId: string | null;
  theme: string;
  canTeach: boolean;
  /** Select a concept from outside (the Ctrl+K palette); n changes on every request. */
  selectRequest?: { id: string; n: number } | null;
}

const SUBJECTS = [
  { id: null, label: "Everything" },
  { id: "maths", label: "Mathematics" },
  { id: "physics", label: "Physics" },
  { id: "ai", label: "AI & ML" },
] as const;

export const MapView: React.FC<MapViewProps> = ({
  graph,
  recall,
  path,
  onShowPath,
  onClearPath,
  onTeach,
  onSend,
  flashId,
  theme,
  canTeach,
  selectRequest,
}) => {
  const [selected, setSelected] = useState<string | null>(selectRequest?.id ?? null);
  const [subject, setSubject] = useState<string | null>(null);

  useEffect(() => {
    if (!selectRequest) return;
    setSubject(null);
    setSelected(selectRequest.id);
  }, [selectRequest]);

  const idByName = useMemo(
    () => new Map(graph.concepts.map((c) => [c.name, c.id])),
    [graph.concepts]
  );
  const shadows: Shadow[] = useMemo(
    () =>
      (recall?.unresolved_misconceptions ?? []).map((m) => ({
        rootId: m.root_concept_id,
        blocked: m.blocked_concepts.map((n) => idByName.get(n)).filter(Boolean) as string[],
      })),
    [recall, idByName]
  );

  const shown: FullGraphResponse = useMemo(() => {
    if (!subject) return graph;
    const keep = new Set(graph.concepts.filter((c) => c.subject === subject).map((c) => c.id));
    return {
      ...graph,
      concepts: graph.concepts.filter((c) => keep.has(c.id)),
      edges: graph.edges.filter((e) => keep.has(e.source) && keep.has(e.target)),
    };
  }, [graph, subject]);

  const lit = graph.concepts.filter((c) => c.mastery >= 0.65).length;
  const worst = recall?.unresolved_misconceptions
    .slice()
    .sort((a, b) => b.blocked_concepts.length - a.blocked_concepts.length)[0];
  const due = recall?.due_concepts ?? [];

  const subjectIndex = SUBJECTS.findIndex((s) => s.id === subject);

  return (
    <section className={`map-view ${selected ? "has-inspector" : ""}`} aria-label="Your map">
      <SkyCanvas
        graph={shown}
        shadows={shadows}
        path={path}
        selectedId={selected}
        onSelect={setSelected}
        flashId={flashId}
        bottomInset={worst || due.length > 0 ? 262 : 130}
        rightInset={selected ? 400 : 0}
        theme={theme}
      />

      <header className="map-head">
        <h1 className="map-title">
          <span className="map-count">{lit}</span> of {graph.concepts.length} ideas are lit
        </h1>
        <p className="map-sub">
          Foundations burn at the centre. Each ring out is one more step, and brighter means better
          understood.
        </p>

        <div className="seg-group" role="group" aria-label="Show subject" style={{ ["--i" as string]: subjectIndex, ["--n" as string]: SUBJECTS.length }}>
          <span className="seg-thumb" aria-hidden="true" />
          {SUBJECTS.map((s) => (
            <button
              key={s.label}
              type="button"
              className={`seg ${subject === s.id ? "on" : ""}`}
              aria-pressed={subject === s.id}
              onClick={() => setSubject(s.id)}
            >
              {s.label}
            </button>
          ))}
        </div>
        {path && (
          <button type="button" className="btn btn-quiet path-clear" onClick={onClearPath}>
            Hide the path to {path.target_name}
          </button>
        )}
      </header>

      <div className="map-key" aria-hidden="true">
        <span className="key-row">
          <span className="key-ramp" />
          <span className="key-ends">
            <span>Unlit</span>
            <span>Mastered</span>
          </span>
        </span>
        <span className="key-row key-shadow">
          <span className="key-ring" />
          A misconception, and the ideas in its shadow
        </span>
      </div>

      <div className="map-dock">
        {(worst || due.length > 0) && (
          <div className="recall">
            {worst && (
              <div className="recall-row is-shadow">
                <span className="recall-mark" aria-hidden="true" />
                <p>
                  Your idea that <q>{lowerFirst(worst.statement)}</q> is dimming{" "}
                  {worst.blocked_concepts.length > 0
                    ? `${worst.blocked_concepts.length} ideas built on ${worst.root_concept_name}.`
                    : `${worst.root_concept_name}.`}
                </p>
                <button
                  type="button"
                  className="btn btn-sm"
                  disabled={!canTeach}
                  onClick={() =>
                    onSend(
                      `Help me fix my misconception about ${worst.root_concept_name} (\`${worst.root_concept_id}\`): "${worst.statement}"`
                    )
                  }
                >
                  Clear it up
                </button>
              </div>
            )}
            {due.length > 0 && (
              <div className="recall-row is-due">
                <span className="recall-mark" aria-hidden="true" />
                <p>Fading since last time: {listNames(due.map((c) => c.name))}.</p>
                <button
                  type="button"
                  className="btn btn-sm"
                  disabled={!canTeach}
                  onClick={() =>
                    onSend(`Quiz me on what's fading: ${due.map((c) => c.name).join(", ")}.`)
                  }
                >
                  Review them
                </button>
              </div>
            )}
          </div>
        )}
        <Composer
          placeholder="What do you want to understand?"
          onSend={onSend}
          disabled={!canTeach}
          disabledHint="The tutor runs in the desktop app. Start it with npm run tauri:dev."
          large
        />
      </div>

      {selected && (
        <Inspector
          conceptId={selected}
          idByName={idByName}
          onClose={() => setSelected(null)}
          onSelect={setSelected}
          onShowPath={onShowPath}
          onTeach={onTeach}
          canTeach={canTeach}
        />
      )}
    </section>
  );
};

interface InspectorProps {
  conceptId: string;
  idByName: Map<string, string>;
  onClose: () => void;
  onSelect: (id: string) => void;
  onShowPath: (id: string) => void;
  onTeach: (id: string, name: string) => void;
  canTeach: boolean;
}

const Inspector: React.FC<InspectorProps> = ({
  conceptId,
  idByName,
  onClose,
  onSelect,
  onShowPath,
  onTeach,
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

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const c = detail?.concept;
  const open = detail?.misconceptions.filter((m) => !m.resolved) ?? [];

  const chips = (names: string[]) =>
    names.map((n) => {
      const id = idByName.get(n);
      return id ? (
        <button key={n} type="button" className="chip" onClick={() => onSelect(id)}>
          {n}
        </button>
      ) : (
        <span key={n} className="chip">
          {n}
        </span>
      );
    });

  return (
    <aside className="inspector" aria-label="Concept details">
      <button type="button" className="icon-btn inspector-close" onClick={onClose} aria-label="Close">
        <X size={16} />
      </button>
      {error && <p className="inspector-error">Couldn't load this concept: {error}</p>}
      {!c && !error && (
        <div className="inspector-loading" aria-label="Reading the graph">
          <span className="skel skel-sm" />
          <span className="skel skel-lg" />
          <span className="skel" />
          <span className="skel" />
          <span className="skel skel-md" />
        </div>
      )}
      {c && (
        <div className="inspector-body" key={c.id}>
          <p className="inspector-subject">{subjectName(c.subject)}</p>
          <h2 className="inspector-title">{c.name}</h2>
          <div className="mastery">
            <div className="mastery-track">
              <span
                className="mastery-fill"
                style={{ width: `${Math.max(3, c.mastery * 100)}%`, background: masteryColor(c.mastery) }}
              />
            </div>
            <p className="mastery-text">
              <strong>{Math.round(c.mastery * 100)}%</strong> understood, {masteryWord(c.mastery)}
              {c.due_for_review && <span className="due"> and due for review</span>}
            </p>
          </div>
          <p className="inspector-desc">{c.description}</p>

          {open.map((m) => (
            <div key={m.id} className="shadow-note">
              <p className="shadow-note-head">Casting a shadow</p>
              <p className="shadow-note-body">{m.statement}</p>
            </div>
          ))}

          {detail!.prerequisites.length > 0 && (
            <div className="inspector-group">
              <h3>Rests on</h3>
              <div className="chips">{chips(detail!.prerequisites)}</div>
            </div>
          )}
          {detail!.unlocks.length > 0 && (
            <div className="inspector-group">
              <h3>Opens up</h3>
              <div className="chips">{chips(detail!.unlocks)}</div>
            </div>
          )}
          {detail!.bridges.length > 0 && (
            <div className="inspector-group">
              <h3>Bridges you already have</h3>
              <div className="chips">{chips(detail!.bridges.map((b) => b.name))}</div>
            </div>
          )}

          <div className="inspector-actions">
            <button
              type="button"
              className="btn btn-primary"
              disabled={!canTeach}
              onClick={() => onTeach(c.id, c.name)}
            >
              Teach me {c.name}
            </button>
            <button type="button" className="btn" onClick={() => onShowPath(c.id)}>
              Show the path to it
            </button>
          </div>
        </div>
      )}
    </aside>
  );
};

function subjectName(s: string) {
  return s === "maths" ? "Mathematics" : s === "physics" ? "Physics" : s === "ai" ? "AI & ML" : s;
}

function lowerFirst(s: string) {
  const t = s.replace(/\.$/, "");
  return t.charAt(0).toLowerCase() + t.slice(1);
}

function listNames(names: string[]) {
  if (names.length <= 3) return names.join(", ").replace(/, ([^,]*)$/, " and $1");
  return `${names.slice(0, 3).join(", ")} and ${names.length - 3} more`;
}

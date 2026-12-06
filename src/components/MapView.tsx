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
}) => {
  const [selected, setSelected] = useState<string | null>(null);
  const [subject, setSubject] = useState<string | null>(null);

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

  return (
    <section className={`map-view ${selected ? "has-inspector" : ""}`} aria-label="Your map">
      <SkyCanvas
        graph={shown}
        shadows={shadows}
        path={path}
        selectedId={selected}
        onSelect={setSelected}
        flashId={flashId}
        bottomInset={176}
        rightInset={selected ? 380 : 0}
        theme={theme}
      />

      <header className="map-head">
        <h1 className="map-title">
          {lit} of {graph.concepts.length} ideas are lit.
        </h1>
        <p className="map-sub">
          Foundations sit at the centre; each ring is one step further out. Brighter means better
          understood.
        </p>
        <div className="map-legend" aria-hidden="true">
          <span className="legend-ramp" />
          <span className="legend-ends">
            <span>unlit</span>
            <span>mastered</span>
          </span>
          <span className="legend-shadow">
            <span className="legend-shadow-swatch" /> shadow cast by a misconception
          </span>
        </div>
      </header>

      <nav className="map-filter" aria-label="Filter by subject">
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
        {path && (
          <button type="button" className="seg seg-path" onClick={onClearPath}>
            Hide path to {path.target_name}
          </button>
        )}
      </nav>

      <div className="map-dock">
        {(worst || due.length > 0) && (
          <div className="recall">
            {worst && (
              <p>
                Your idea that <q>{lowerFirst(worst.statement)}</q> is casting a shadow over{" "}
                {worst.blocked_concepts.length > 0
                  ? `${worst.blocked_concepts.length} ideas built on ${worst.root_concept_name}.`
                  : `${worst.root_concept_name}.`}
                <button
                  type="button"
                  className="link-btn"
                  disabled={!canTeach}
                  onClick={() =>
                    onSend(
                      `Help me fix my misconception about ${worst.root_concept_name} (\`${worst.root_concept_id}\`): "${worst.statement}"`
                    )
                  }
                >
                  Clear it up first
                </button>
              </p>
            )}
            {due.length > 0 && (
              <p className="recall-due">
                Fading since last time: {listNames(due.map((c) => c.name))}.
                <button
                  type="button"
                  className="link-btn"
                  disabled={!canTeach}
                  onClick={() =>
                    onSend(`Quiz me on what's fading: ${due.map((c) => c.name).join(", ")}.`)
                  }
                >
                  Review them
                </button>
              </p>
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
      {!c && !error && <p className="inspector-loading">Reading the graph…</p>}
      {c && (
        <>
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
              Show the path here
            </button>
          </div>
        </>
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

import React from "react";
import { registeredComponents } from "@components/index";
import type { FullGraphResponse } from "../types/lumen";

interface SidebarProps {
  graph: FullGraphResponse | null;
  subjectFilter: string | null;
  onSelectSubject: (subject: string | null) => void;
  openComponents: string[];
  onToggleComponent: (componentId: string) => void;
  onAskSessionRecall: (sessionId: string, summary: string) => void;
}

export const Sidebar: React.FC<SidebarProps> = ({
  graph,
  subjectFilter,
  onSelectSubject,
  openComponents,
  onToggleComponent,
  onAskSessionRecall,
}) => {
  const concepts = graph?.concepts ?? [];
  const unresolved = (graph?.misconceptions ?? []).filter((m) => !m.resolved);

  const countFor = (subj: string | null) =>
    subj ? concepts.filter((c) => c.subject === subj).length : concepts.length;

  return (
    <aside className="sidebar">
      <div className="sidebar-section">
        <h4>Subjects</h4>
        {[
          { id: null, label: "All Concepts" },
          { id: "maths", label: "Mathematics" },
          { id: "physics", label: "Physics" },
          { id: "ai", label: "AI & ML" },
        ].map((s) => (
          <button
            key={String(s.id)}
            type="button"
            className={`sidebar-item ${subjectFilter === s.id ? "active" : ""}`}
            onClick={() => onSelectSubject(s.id)}
          >
            <span>{s.label}</span>
            <span className="sidebar-badge">{countFor(s.id)}</span>
          </button>
        ))}
      </div>

      <div className="sidebar-section">
        <h4>Interactive Labs</h4>
        {registeredComponents.map(({ manifest }) => {
          const isOpen = openComponents.includes(manifest.id);
          return (
            <button
              key={manifest.id}
              type="button"
              className={`sidebar-item ${isOpen ? "active" : ""}`}
              onClick={() => onToggleComponent(manifest.id)}
            >
              <span>{manifest.title}</span>
              <span className="sidebar-badge">{isOpen ? "Open" : "+"}</span>
            </button>
          );
        })}
      </div>

      <div className="sidebar-section">
        <h4>
          Open Misconceptions{" "}
          <span className="sidebar-badge warn" style={{ marginLeft: 4 }}>
            {unresolved.length}
          </span>
        </h4>
        {unresolved.length === 0 ? (
          <p style={{ fontSize: 12, color: "var(--text-muted)", margin: "4px 6px" }}>
            None unresolved.
          </p>
        ) : (
          unresolved.map((m) => (
            <div key={m.id} className="misc-alert" style={{ marginBottom: 6 }}>
              <div style={{ fontWeight: 600, fontSize: 11, marginBottom: 2 }}>
                {m.concept_name}
              </div>
              <div style={{ fontSize: 11, lineHeight: 1.35 }}>{m.statement}</div>
            </div>
          ))
        )}
      </div>

      <div className="sidebar-section">
        <h4>Sessions</h4>
        {(graph?.sessions ?? []).slice(0, 5).map((s) => (
          <div
            key={s.id}
            className="session-card-sm"
            style={{ cursor: "pointer" }}
            onClick={() => onAskSessionRecall(s.id, s.summary)}
            title="Click to revisit this session with Lumen"
          >
            <span className="session-id">{s.id}</span>
            <p>{s.summary}</p>
          </div>
        ))}
      </div>
    </aside>
  );
};

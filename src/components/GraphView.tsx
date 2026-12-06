import React, { useEffect, useRef, useState } from "react";
import cytoscape, { type Core } from "cytoscape";
import { X, Route, Sparkles, AlertTriangle, RefreshCw } from "lucide-react";
import type {
  ConceptDetail,
  FullGraphResponse,
  LearningPathResponse,
} from "../types/lumen";
import { api } from "../lib/tauri";

interface GraphViewProps {
  graph: FullGraphResponse | null;
  learningPath: LearningPathResponse | null;
  subjectFilter: string | null;
  onSubjectFilterChange: (subject: string | null) => void;
  onSelectLearningPath: (targetId: string) => void;
  onClearLearningPath: () => void;
  onTeachConcept: (conceptId: string, conceptName: string) => void;
  lastUpdatedConceptId: string | null;
}

/** Interpolate mastery 0..1 from cool slate-blue -> teal -> warm amber/gold */
function masteryColor(mastery: number): string {
  const m = Math.max(0, Math.min(1, mastery));
  if (m < 0.5) {
    const t = m * 2;
    const r = Math.round(78 + (31 - 78) * t);
    const g = Math.round(108 + (157 - 108) * t);
    const b = Math.round(158 + (139 - 158) * t);
    return `rgb(${r}, ${g}, ${b})`;
  } else {
    const t = (m - 0.5) * 2;
    const r = Math.round(31 + (217 - 31) * t);
    const g = Math.round(157 + (142 - 157) * t);
    const b = Math.round(139 + (43 - 139) * t);
    return `rgb(${r}, ${g}, ${b})`;
  }
}

export const GraphView: React.FC<GraphViewProps> = ({
  graph,
  learningPath,
  subjectFilter,
  onSubjectFilterChange,
  onSelectLearningPath,
  onClearLearningPath,
  onTeachConcept,
  lastUpdatedConceptId,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const cyRef = useRef<Core | null>(null);
  const [selectedDetail, setSelectedDetail] = useState<ConceptDetail | null>(null);
  const [pathTarget, setPathTarget] = useState<string>("gradient-descent");

  // Build / refresh Cytoscape elements from Relate data
  useEffect(() => {
    if (!containerRef.current || !graph) return;

    const elements: cytoscape.ElementDefinition[] = [];
    const conceptSet = new Set(graph.concepts.map((c) => c.id));

    for (const c of graph.concepts) {
      elements.push({
        data: {
          id: c.id,
          label: c.name,
          kind: "concept",
          subject: c.subject,
          mastery: c.mastery,
          color: masteryColor(c.mastery),
          size: Math.round(28 + c.importance * 26),
          due: c.due_for_review ? "yes" : "no",
          hasMisc: c.unresolved_misconception_count > 0 ? "yes" : "no",
        },
      });
    }

    // Add unresolved Misconception nodes as distinct first-class nodes!
    for (const m of graph.misconceptions) {
      if (m.resolved || !conceptSet.has(m.concept_id)) continue;
      elements.push({
        data: {
          id: m.id,
          label: `⚠ ${m.statement.slice(0, 34)}…`,
          kind: "misconception",
          color: "#c6363c",
          size: 26,
        },
      });
      elements.push({
        data: {
          id: `edge-misc-${m.id}`,
          source: m.concept_id,
          target: m.id,
          edgeType: "HAS_MISCONCEPTION",
        },
      });
    }

    for (const e of graph.edges) {
      if (!conceptSet.has(e.source) || !conceptSet.has(e.target)) continue;
      elements.push({
        data: {
          id: e.id,
          source: e.source,
          target: e.target,
          edgeType: e.edge_type,
        },
      });
    }

    const existing = cyRef.current;
    if (existing) {
      existing.destroy();
    }

    const cy = cytoscape({
      container: containerRef.current,
      elements,
      style: [
        {
          selector: 'node[kind = "concept"]',
          style: {
            "background-color": "data(color)",
            width: "data(size)",
            height: "data(size)",
            label: "data(label)",
            "font-size": 10,
            "font-family": '"Segoe UI", sans-serif',
            color: "#333945",
            "text-valign": "bottom",
            "text-margin-y": 5,
            "border-width": 2,
            "border-color": "#ffffff",
            "transition-property": "background-color, border-color, width, height, opacity",
            "transition-duration": 300,
          },
        },
        {
          selector: 'node[due = "yes"]',
          style: {
            "border-width": 3,
            "border-color": "#e6a145",
            "overlay-color": "#e6a145",
            "overlay-opacity": 0.14,
            "overlay-padding": 6,
          },
        },
        {
          selector: 'node[hasMisc = "yes"]',
          style: {
            "border-width": 3.5,
            "border-color": "#c6363c",
          },
        },
        {
          selector: 'node[kind = "misconception"]',
          style: {
            shape: "diamond",
            "background-color": "#c6363c",
            width: 24,
            height: 24,
            label: "data(label)",
            "font-size": 9,
            color: "#c6363c",
            "text-valign": "bottom",
            "text-margin-y": 4,
            "border-width": 2,
            "border-color": "#ffffff",
          },
        },
        {
          selector: "edge",
          style: {
            width: 1.4,
            "line-color": "rgba(120, 128, 145, 0.38)",
            "target-arrow-color": "rgba(120, 128, 145, 0.48)",
            "target-arrow-shape": "triangle",
            "curve-style": "bezier",
            "arrow-scale": 0.75,
          },
        },
        {
          selector: 'edge[edgeType = "APPLIES_TO"]',
          style: {
            "line-color": "#0f8a7c",
            "target-arrow-color": "#0f8a7c",
            "line-style": "dashed",
            width: 2,
          },
        },
        {
          selector: 'edge[edgeType = "HAS_MISCONCEPTION"]',
          style: {
            "line-color": "#c6363c",
            "target-arrow-color": "#c6363c",
            "line-style": "dotted",
            width: 1.8,
          },
        },
        {
          selector: ".dimmed",
          style: {
            opacity: 0.18,
          },
        },
        {
          selector: ".path-highlight",
          style: {
            opacity: 1,
            "border-width": 4,
            "border-color": "#f59e0b",
            "line-color": "#f59e0b",
            "target-arrow-color": "#f59e0b",
            width: 3,
          },
        },
      ],
      layout: {
        name: "cose",
        animate: true,
        animationDuration: 550,
        idealEdgeLength: () => 85,
        nodeRepulsion: () => 6500,
        padding: 36,
      },
    });

    cy.on("tap", 'node[kind = "concept"]', async (evt) => {
      const id = evt.target.id();
      try {
        const detail = await api.getConceptDetail(id);
        setSelectedDetail(detail);
      } catch (err) {
        console.error(err);
      }
    });

    cyRef.current = cy;
    return () => {
      cy.destroy();
      cyRef.current = null;
    };
  }, [graph]);

  // Apply Learning Path highlight mode
  useEffect(() => {
    const cy = cyRef.current;
    if (!cy) return;
    cy.elements().removeClass("dimmed path-highlight");

    if (!learningPath) return;
    const nodeSet = new Set(learningPath.highlighted_node_ids);
    const edgeSet = new Set(
      learningPath.highlighted_edges.map(([a, b]) => `${a}->${b}`)
    );

    cy.elements().addClass("dimmed");
    cy.nodes().forEach((n) => {
      if (nodeSet.has(n.id())) {
        n.removeClass("dimmed").addClass("path-highlight");
      }
    });
    cy.edges().forEach((e) => {
      const key = `${e.data("source")}->${e.data("target")}`;
      if (edgeSet.has(key)) {
        e.removeClass("dimmed").addClass("path-highlight");
      }
    });
  }, [learningPath, graph]);

  // Pulse node on live Relate write
  useEffect(() => {
    const cy = cyRef.current;
    if (!cy || !lastUpdatedConceptId) return;
    const node = cy.getElementById(lastUpdatedConceptId);
    if (node.length > 0) {
      node.animate(
        { style: { "border-width": 6, "border-color": "#f59e0b" } },
        { duration: 350 }
      );
    }
  }, [lastUpdatedConceptId]);

  return (
    <div className="graph-view">
      <div className="graph-toolbar">
        <div className="preset-row">
          {[
            { id: null, label: "All Subjects" },
            { id: "maths", label: "Maths" },
            { id: "physics", label: "Physics" },
            { id: "ai", label: "AI / ML" },
          ].map((f) => (
            <button
              key={String(f.id)}
              type="button"
              className={`chip-btn ${subjectFilter === f.id ? "active" : ""}`}
              onClick={() => onSubjectFilterChange(f.id)}
            >
              {f.label}
            </button>
          ))}
        </div>

        <div className="preset-row" style={{ alignItems: "center" }}>
          <Route size={14} />
          <select
            className="mono-input"
            style={{ width: 185 }}
            value={pathTarget}
            onChange={(e) => setPathTarget(e.target.value)}
            aria-label="Learning path target"
          >
            {(graph?.concepts ?? []).map((c) => (
              <option key={c.id} value={c.id}>
                {c.name} ({Math.round(c.mastery * 100)}%)
              </option>
            ))}
          </select>
          <button
            type="button"
            className="btn-primary-sm"
            onClick={() => onSelectLearningPath(pathTarget)}
          >
            Light Up Path
          </button>
          {learningPath && (
            <button
              type="button"
              className="btn-ghost-sm"
              onClick={onClearLearningPath}
            >
              Clear Path
            </button>
          )}
          <button
            type="button"
            className="icon-btn"
            title="Fit graph"
            onClick={() => cyRef.current?.fit(undefined, 36)}
          >
            <RefreshCw size={14} />
          </button>
        </div>
      </div>

      <div className="graph-canvas-area">
        <div ref={containerRef} className="cy-container" />

        <div className="graph-legend">
          <span>
            <i className="legend-dot" style={{ background: "#4e6c9e" }} />
            Weak (0.0)
          </span>
          <span>
            <i className="legend-dot" style={{ background: "#1f9d8b" }} />
            Developing (0.5)
          </span>
          <span>
            <i className="legend-dot" style={{ background: "#d98e2b" }} />
            Mastered (1.0)
          </span>
          <span>
            <i className="legend-dot" style={{ background: "#c6363c" }} />
            Unresolved Misconception
          </span>
          <span>--- Cross-subject APPLIES_TO</span>
        </div>

        {selectedDetail && (
          <aside className="node-inspector">
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
              <div>
                <span className={`subject-pill subject-${selectedDetail.concept.subject}`}>
                  {selectedDetail.concept.subject}
                </span>
                <h3 style={{ margin: "6px 0 2px", fontFamily: "var(--font-serif)", fontSize: 19 }}>
                  {selectedDetail.concept.name}
                </h3>
                <span className="mono" style={{ fontSize: 11, color: "var(--text-muted)" }}>
                  {selectedDetail.concept.id}
                </span>
              </div>
              <button
                type="button"
                className="icon-btn"
                onClick={() => setSelectedDetail(null)}
              >
                <X size={14} />
              </button>
            </div>

            <p style={{ margin: 0, fontSize: 13, color: "var(--text-secondary)", lineHeight: 1.5 }}>
              {selectedDetail.concept.description}
            </p>

            <div>
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12, marginBottom: 4 }}>
                <span>Mastery</span>
                <span className="mono">{Math.round(selectedDetail.concept.mastery * 100)}%</span>
              </div>
              <div className="mastery-bar">
                <div
                  className="mastery-fill"
                  style={{
                    width: `${Math.round(selectedDetail.concept.mastery * 100)}%`,
                    background: masteryColor(selectedDetail.concept.mastery),
                  }}
                />
              </div>
            </div>

            <button
              type="button"
              className="btn-primary"
              style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 6 }}
              onClick={() =>
                onTeachConcept(selectedDetail.concept.id, selectedDetail.concept.name)
              }
            >
              <Sparkles size={14} /> Teach me this
            </button>

            {selectedDetail.misconceptions.length > 0 && (
              <div>
                <h4 style={{ margin: "4px 0 6px", fontSize: 11, textTransform: "uppercase", color: "var(--text-muted)" }}>
                  Misconceptions
                </h4>
                <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                  {selectedDetail.misconceptions.map((m) => (
                    <div key={m.id} className="misc-alert">
                      <div style={{ display: "flex", alignItems: "center", gap: 5, fontWeight: 600, marginBottom: 2 }}>
                        <AlertTriangle size={12} />
                        {m.resolved ? "Resolved" : "Unresolved"}
                      </div>
                      {m.statement}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {selectedDetail.bridges.length > 0 && (
              <div>
                <h4 style={{ margin: "4px 0 6px", fontSize: 11, textTransform: "uppercase", color: "var(--text-muted)" }}>
                  Cross-Subject Bridges You Know
                </h4>
                <div className="preset-row">
                  {selectedDetail.bridges.map((b) => (
                    <span key={b.id} className="chip-btn">
                      {b.name} ({Math.round(b.mastery * 100)}%)
                    </span>
                  ))}
                </div>
              </div>
            )}

            {selectedDetail.prerequisites.length > 0 && (
              <div style={{ fontSize: 12, color: "var(--text-secondary)" }}>
                <strong>Prerequisites:</strong> {selectedDetail.prerequisites.join(", ")}
              </div>
            )}

            {selectedDetail.sessions.length > 0 && (
              <div>
                <h4 style={{ margin: "4px 0 6px", fontSize: 11, textTransform: "uppercase", color: "var(--text-muted)" }}>
                  Past Sessions
                </h4>
                {selectedDetail.sessions.map((s) => (
                  <div key={s.id} className="session-card-sm">
                    <span className="session-id">{s.id}</span>
                    <p>{s.summary}</p>
                  </div>
                ))}
              </div>
            )}
          </aside>
        )}
      </div>
    </div>
  );
};

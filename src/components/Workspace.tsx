import React from "react";
import { componentById, registeredComponents } from "@components/index";
import type { PendingComponentAction } from "@components/types";
import { Columns2, Square } from "lucide-react";

interface WorkspaceProps {
  openComponents: string[];
  layout: "single" | "split";
  onLayoutChange: (layout: "single" | "split") => void;
  onOpenComponent: (id: string) => void;
  pendingAction: PendingComponentAction | null;
  onActionHandled: (actionId: string) => void;
  onStateChange: (componentId: string, state: Record<string, unknown>) => void;
  onEmitEvent: (componentId: string, event: string, payload: Record<string, unknown>) => void;
}

export const Workspace: React.FC<WorkspaceProps> = ({
  openComponents,
  layout,
  onLayoutChange,
  onOpenComponent,
  pendingAction,
  onActionHandled,
  onStateChange,
  onEmitEvent,
}) => {
  return (
    <div className="workspace-container">
      <div className="workspace-launcher">
        <div className="preset-row">
          {registeredComponents.map(({ manifest }) => (
            <button
              key={manifest.id}
              type="button"
              className={`chip-btn ${openComponents.includes(manifest.id) ? "active" : ""}`}
              onClick={() => onOpenComponent(manifest.id)}
            >
              {manifest.title}
            </button>
          ))}
        </div>
        <div className="preset-row">
          <button
            type="button"
            className={`icon-btn ${layout === "single" ? "active" : ""}`}
            title="Single view"
            onClick={() => onLayoutChange("single")}
          >
            <Square size={14} />
          </button>
          <button
            type="button"
            className={`icon-btn ${layout === "split" ? "active" : ""}`}
            title="Side-by-side split view"
            onClick={() => onLayoutChange("split")}
          >
            <Columns2 size={14} />
          </button>
        </div>
      </div>

      {openComponents.length === 0 ? (
        <div className="workspace-empty">
          <h2>Your Study Workspace</h2>
          <p style={{ maxWidth: 420, lineHeight: 1.55 }}>
            Ask Lumen to teach a topic like <strong>&ldquo;Teach me gradient descent&rdquo;</strong>{" "}
            and it will inspect your Relate knowledge graph, open the right interactive lab,
            and guide you step by step.
          </p>
          <div className="preset-row">
            {registeredComponents.map(({ manifest }) => (
              <button
                key={manifest.id}
                type="button"
                className="btn-primary"
                onClick={() => onOpenComponent(manifest.id)}
              >
                Open {manifest.title}
              </button>
            ))}
          </div>
        </div>
      ) : (
        <div className={`workspace-grid ${layout === "split" && openComponents.length > 1 ? "split" : ""}`}>
          {openComponents.map((id) => {
            const entry = componentById[id];
            if (!entry) return null;
            const Comp = entry.Component;
            return (
              <Comp
                key={id}
                manifest={entry.manifest}
                pendingAction={pendingAction}
                onActionHandled={onActionHandled}
                onStateChange={onStateChange}
                onEmitEvent={onEmitEvent}
              />
            );
          })}
        </div>
      )}
    </div>
  );
};

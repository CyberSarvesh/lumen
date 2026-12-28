import type React from "react";

export interface ComponentActionSpec {
  args: Record<string, string>;
  desc: string;
}

export interface ComponentManifest {
  id: string;
  title: string;
  subject: "maths" | "physics" | "chemistry" | "biology" | "ai";
  description: string;
  concepts: string[];
  state: Record<string, unknown>;
  actions: Record<string, ComponentActionSpec>;
  events: string[];
}

export interface PendingComponentAction {
  id: string;
  componentId: string;
  action: string;
  args: Record<string, unknown>;
  timestamp: number;
  /** Putting a reopened lesson back as it was, not showing something new. */
  replay?: boolean;
  /** The learner asked for it, so it isn't announced. */
  quiet?: boolean;
  /** The connected AI app doing it, when it isn't Lumen's tutor. */
  via?: string;
}

export interface ComponentProps {
  manifest: ComponentManifest;
  pendingAction: PendingComponentAction | null;
  onActionHandled: (actionId: string) => void;
  onStateChange: (componentId: string, state: Record<string, unknown>) => void;
  onEmitEvent: (componentId: string, event: string, payload: Record<string, unknown>) => void;
}

export interface RegisteredComponent {
  manifest: ComponentManifest;
  /** Loaded on first render: wrap it in <Suspense>. */
  Component: React.ComponentType<ComponentProps> | React.LazyExoticComponent<React.ComponentType<ComponentProps>>;
}

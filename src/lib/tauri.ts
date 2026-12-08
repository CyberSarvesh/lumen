import { invoke } from "@tauri-apps/api/core";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import type { ComponentManifest } from "@components/types";
import type {
  ApiKeyStatus,
  AssessorOutcome,
  ConceptDetail,
  FullGraphResponse,
  LearningPathResponse,
  MasteryPoint,
  NotebookPage,
  StartupRecall,
} from "../types/lumen";
import { demo } from "./demo";
import { previewHistory } from "./history";

export function isTauriRuntime(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

export const api = {
  getFullGraph: (subject?: string | null) =>
    isTauriRuntime()
      ? invoke<FullGraphResponse>("get_full_graph", { subject: subject ?? null })
      : demo.graph(subject),

  getConceptDetail: (conceptId: string) =>
    isTauriRuntime()
      ? invoke<ConceptDetail>("get_concept_detail", { conceptId })
      : demo.detail(conceptId),

  getMasteryHistory: (conceptId?: string | null) =>
    isTauriRuntime()
      ? invoke<MasteryPoint[]>("get_mastery_history", { conceptId: conceptId ?? null })
      : Promise.resolve(previewHistory(conceptId)),

  getLearningPath: (targetId: string) =>
    isTauriRuntime()
      ? invoke<LearningPathResponse>("get_learning_path", { targetId })
      : demo.path(targetId),

  getStartupRecall: () =>
    isTauriRuntime() ? invoke<StartupRecall>("get_startup_recall") : demo.recall(),

  registerComponents: (manifests: ComponentManifest[]) =>
    invoke("register_components", { manifests }),

  reportComponentState: (componentId: string, componentState: Record<string, unknown>) =>
    invoke("report_component_state", { componentId, componentState }),

  reportInteractionEvent: (
    componentId: string,
    event: string,
    payload: Record<string, unknown>
  ) =>
    invoke("report_interaction_event", {
      event: {
        component_id: componentId,
        event,
        payload,
        timestamp: new Date().toISOString(),
      },
    }),

  sendTutorMessage: (message: string, focusConcept?: string | null) =>
    invoke("send_tutor_message", { message, focusConcept: focusConcept ?? null }),

  submitCheckAnswer: (submission: {
    concept_id: string;
    prompt: string;
    kind: string;
    options?: string[];
    expected_answer?: string;
    answer_given: string;
    misconception_hint?: string;
    confidence?: number;
    reasoning?: string;
    unsure?: boolean;
  }) => invoke<AssessorOutcome>("submit_check_answer", { submission }),

  listNotes: () => (isTauriRuntime() ? invoke<NotebookPage[]>("list_notes") : demo.notes()),

  getApiKeyStatus: () => invoke<ApiKeyStatus>("get_api_key_status"),

  saveApiKey: (provider: "gemini" | "anthropic", key: string) =>
    invoke("save_api_key", { provider, key }),

  deleteApiKey: (provider: "gemini" | "anthropic") =>
    invoke("delete_api_key", { provider }),

  setActiveProvider: (provider: "gemini" | "anthropic") =>
    invoke("set_active_provider", { provider }),

  resetGraphStore: () => invoke<FullGraphResponse>("reset_graph_store"),
};

export function onTauriEvent<T>(
  eventName: string,
  handler: (payload: T) => void
): Promise<UnlistenFn> {
  if (!isTauriRuntime()) {
    return Promise.resolve(() => {});
  }
  return listen<T>(eventName, (ev) => handler(ev.payload));
}

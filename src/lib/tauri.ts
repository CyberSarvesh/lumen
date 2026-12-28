import { invoke } from "@tauri-apps/api/core";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import type { ComponentManifest } from "@components/types";
import type {
  VaultRenamed,
  ApiKeyStatus,
  AiAppsStatus,
  DocumentReader,
  MapPack,
  MapProposal,
  PackIdea,
  StudyFile,
  ProposedIdea,
  LlmProvider,
  ProviderSettings,
  ImportPlan,
  ImportPick,
  ImportResult,
  StartState,
  AssessorOutcome,
  ConceptDetail,
  SimilarIdea,
  FullGraphResponse,
  LearningPathResponse,
  MasteryPoint,
  NotebookPage,
  NoteTies,
  VaultNote,
  VaultSuggestion,
  ExplainOutcome,
  StartupRecall,
} from "../types/lumen";
import { demo } from "./demo";
import type { Level } from "./placement";
import type { Shelf } from "./plugins/shelf";
import { previewHistory } from "./history";
import { previewVault } from "./vault";

export interface LessonInfo {
  session_id: string;
  started_at: string;
  messages: number;
  /** The lesson page as it was saved, if it was. */
  screen?: unknown;
  /** The page rebuilt from the tutor's conversation, if no screen copy exists. */
  rebuilt?: unknown;
}

export interface LessonSummary {
  session_id: string;
  title: string;
  started_at: string;
}

export function isTauriRuntime(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

export const api = {
  /** Save a picture or film of the map. Resolves with its path, or null in the browser preview. */
  saveShare: async (blob: Blob, name: string): Promise<string | null> => {
    if (isTauriRuntime())
      return invoke<string>("save_share", new Uint8Array(await blob.arrayBuffer()), { headers: { "x-name": name } });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
    return null;
  },
  openShares: () => invoke<void>("open_shares"),

  getFullGraph: (subject?: string | null) =>
    isTauriRuntime()
      ? invoke<FullGraphResponse>("get_full_graph", { subject: subject ?? null })
      : demo.graph(subject),

  getConceptDetail: (conceptId: string) =>
    isTauriRuntime()
      ? invoke<ConceptDetail>("get_concept_detail", { conceptId })
      : demo.detail(conceptId),

  getSimilarIdeas: (conceptId: string) =>
    isTauriRuntime()
      ? invoke<SimilarIdea[]>("get_similar_ideas", { conceptId, limit: 5 }).catch(() => [] as SimilarIdea[])
      : Promise.resolve([] as SimilarIdea[]),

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

  /** Ask the model to correct one drawing, on its own: no tools, no lesson history. */
  redrawDrawing: (source: string, error: string): Promise<string> => invoke("redraw_drawing", { source, error }),

  /** Put the corrected drawing where the broken one was, in the tutor's memory and the saved lesson. */
  swapDrawing: (sessionId: string, before: string, after: string): Promise<void> =>
    invoke("swap_drawing", { sessionId, before, after }),

  submitCheckAnswer: (submission: {
    concept_id: string;
    prompt: string;
    kind: string;
    options?: string[];
    expected_answer?: string;
    answer_given: string;
    misconception_hint?: string;
    misconception_answer?: string;
    confidence?: number;
    reasoning?: string;
    unsure?: boolean;
  }) => invoke<AssessorOutcome>("submit_check_answer", { submission }),

  listVaultNotes: () =>
    isTauriRuntime() ? invoke<VaultNote[]>("list_vault_notes") : Promise.resolve(previewVault.list()),

  saveVaultNote: (path: string, content: string) =>
    isTauriRuntime()
      ? invoke<VaultNote>("save_vault_note", { path, content })
      : Promise.resolve(previewVault.save(path, content)),

  /** Moves the note to the vault's .trash folder (the preview just forgets it). */
  deleteVaultNote: (path: string) =>
    isTauriRuntime() ? invoke<string>("delete_vault_note", { path }) : Promise.resolve(previewVault.remove(path)),

  /** Undo a delete: `trashed` is what deleteVaultNote returned. */
  restoreVaultNote: (trashed: string) =>
    isTauriRuntime()
      ? invoke<VaultNote>("restore_vault_note", { trashed })
      : Promise.resolve().then(() => previewVault.restore(trashed)),

  /** New title: the file and every [[link]] to the note follow. */
  renameVaultNote: (path: string, title: string) =>
    isTauriRuntime()
      ? invoke<VaultRenamed>("rename_vault_note", { path, title })
      : Promise.resolve().then(() => previewVault.rename(path, title)),

  createVaultNote: (title: string, concept?: string | null, body?: string) =>
    isTauriRuntime()
      ? invoke<VaultNote>("create_vault_note", { title, concept: concept ?? null, body: body ?? null })
      : Promise.resolve(previewVault.create(title, concept, body)),

  listVaultSuggestions: () =>
    isTauriRuntime()
      ? invoke<VaultSuggestion[]>("list_vault_suggestions")
      : Promise.resolve(previewVault.suggestions()),

  resolveVaultSuggestion: async (id: string, accept: boolean) =>
    isTauriRuntime()
      ? invoke<VaultNote | null>("resolve_vault_suggestion", { id, accept })
      : previewVault.resolve(id, accept),

  /** Desktop only: the preview grades in App with the same rubric (lib/explain.ts). */
  explainVaultNote: (path: string, explanation: string) =>
    invoke<ExplainOutcome>("explain_vault_note", { path, explanation }),

  /** Desktop only: the preview grows its local graph (lib/growMap.ts). */
  removeLearnerConcept: (conceptId: string) => invoke<FullGraphResponse>("remove_learner_concept", { conceptId }),

  addConceptFromNote: (name: string, subject: string, restsOn: string[], description?: string) =>
    invoke<FullGraphResponse>("add_concept_from_note", { name, subject, description: description ?? null, restsOn }),

  /** Desktop only: a note's ties, from the vault's mirror in Relate. */
  noteTies: (path: string) => invoke<NoteTies>("vault_note_ties", { path }),

  /** A web or mail link, in the system browser, never inside Lumen's own window. */
  openExternal: (url: string) => {
    if (!/^(https?:\/\/|mailto:)/i.test(url)) return Promise.resolve();
    if (isTauriRuntime()) return invoke("open_external", { url });
    window.open(url, "_blank", "noopener,noreferrer");
    return Promise.resolve();
  },

  /** Desktop: the lesson in progress (the tutor keeps it across restarts). */
  getLesson: () => invoke<LessonInfo>("get_lesson"),
  /** Desktop: forget the conversation and start a new lesson. */
  newLesson: () => invoke<LessonInfo>("new_lesson"),
  listLessons: () => invoke<LessonSummary[]>("list_lessons"),
  openLesson: (id: string) => invoke<LessonInfo>("open_lesson", { id }),
  deleteLesson: (id: string) => invoke<void>("delete_lesson", { id }),
  saveLesson: (id: string, title: string, screen: unknown) => invoke<void>("save_lesson", { id, title, screen }),

  listNotes: () => (isTauriRuntime() ? invoke<NotebookPage[]>("list_notes") : demo.notes()),

  getApiKeyStatus: () => invoke<ApiKeyStatus>("get_api_key_status"),

  saveProviderSettings: (providerId: LlmProvider, settings: ProviderSettings) =>
    invoke("save_provider_settings", { providerId, ...settings }),

  listProviderModels: (providerId: LlmProvider) => invoke<string[]>("list_provider_models", { providerId }),

  deleteApiKey: (providerId: LlmProvider) => invoke("delete_api_key", { providerId }),

  setActiveProvider: (providerId: LlmProvider) => invoke("set_active_provider", { providerId }),

  /** Desktop only: other AI apps using this map, over MCP. */
  getAiApps: () => invoke<AiAppsStatus>("get_mcp_status"),
  setAiApps: (on: boolean, notes: boolean) => invoke<AiAppsStatus>("set_mcp", { on, notes }),

  /** Desktop only: allow or refuse a search the tutor asked for. */
  answerLookUp: (id: string, allow: boolean) => invoke<boolean>("answer_look_up", { id, allow }),

  /** Desktop only: a document read into ideas. Proposing changes nothing. */
  documentReader: () => invoke<DocumentReader | null>("document_reader"),
  proposeMap: (title: string, text: string, fresh: boolean) => invoke<MapProposal>("propose_map", { title, text, fresh }),
  addProposedIdeas: (ideas: ProposedIdea[]) => invoke<{ ideas: string[]; links: number }>("add_proposed_ideas", { ideas }),

  /** Desktop only: part of a map in a file. Reading one changes nothing. */
  readMapPack: (text: string, fresh: boolean) => invoke<MapPack>("read_map_pack", { text, fresh }),
  addMapPack: (title: string, ideas: PackIdea[]) => invoke<{ ideas: string[]; links: number }>("add_map_pack", { title, ideas }),
  /** Resolves with where the file went, and what had to be cut or left out. */
  saveMapPack: (title: string, by: string, about: string, ideas: { id: string; about: string }[]) =>
    invoke<[string, string[]]>("save_map_pack", { title, by, about, ideas }),
  /** Desktop only: a friend's levels, to compare. Nothing of it is kept. */
  readStudy: (text: string) => invoke<StudyFile>("read_study", { text }),
  saveStudy: (name: string, ideas: string[]) => invoke<[string, string[]]>("save_study", { name, ideas }),
  listAddedPacks: () => invoke<{ title: string; ideas: number }[]>("list_added_packs"),
  /** Resolves with how many ideas went and how many stayed. */
  removeMapPack: (title: string) => invoke<[number, number]>("remove_map_pack", { title }),
  openPacksFolder: () => invoke<void>("open_packs_folder"),

  /** Desktop only: use `shelf` in lib/plugins, which works in the preview too. */
  plugins: {
    list: () => invoke<Shelf>("list_plugins"),
    add: (id: string, text: string) => invoke<void>("add_plugin", { id, text }),
    remove: (id: string) => invoke<void>("remove_plugin", { id }),
    pause: (id: string, paused: boolean) => invoke<void>("pause_plugin", { id, paused }),
    setOn: (on: boolean) => invoke<void>("set_plugins_on", { on }),
    save: (id: string, value: string) => invoke<void>("save_for_plugin", { id, value }),
    load: (id: string) => invoke<string | null>("load_for_plugin", { id }),
  },

  /** Desktop only: a folder of the learner's notes. Previewing changes nothing. */
  listObsidianVaults: () => invoke<{ name: string; path: string }[]>("list_obsidian_vaults"),
  previewNotesImport: (folder: string) => invoke<ImportPlan>("preview_notes_import", { folder }),
  importNotes: (folder: string, picks: ImportPick[]) => invoke<ImportResult>("import_notes", { folder, picks }),

  /** Ollama or LM Studio, if one is running on this computer, with the models that can teach. */
  findLocalModels: () => invoke<{ id: LlmProvider; label: string; models: string[] }[]>("find_local_models"),
  getStartState: () => invoke<StartState>("get_start_state"),
  /** What a mix-up was recorded from. Desktop only, like the next one. */
  mixUpReason: (id: string) => invoke<{ asked: string; said: string; at: string; via: string }>("mix_up_reason", { id }),
  /** The learner says they don't think this (or, with false, puts it back). */
  disputeMixUp: (id: string, disputed: boolean) => invoke<void>("dispute_mix_up", { id, disputed }),
  /** A ready-made lesson has seen the learner past a mix-up. Desktop only. */
  clearMixUp: (id: string, evidence: string) => invoke<void>("clear_mix_up", { id, evidence }),
  /** Whether starting over would put away anything of the learner's own. */
  holdsTheirWork: () => invoke<boolean>("holds_their_work"),
  /** The map from before the last time they started over. `at` is in seconds. */
  getKeptMap: () => invoke<{ at: number } | null>("get_kept_map"),
  /** Swaps it with the open one. Lumen closes and opens again. */
  bringBackMap: () => invoke<void>("bring_back_map"),
  /** A new map with every idea on it, lit by a few answers. Puts the open one away, like startLearner. */
  startFromAnswers: (levels: Level[], answers: Record<string, unknown>[]) => invoke<FullGraphResponse>("start_from_answers", { levels, answers }),
  startLearner: (kind: "blank" | "sample") => invoke<FullGraphResponse>("start_learner", { kind }),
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

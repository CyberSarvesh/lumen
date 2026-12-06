import React, { useCallback, useEffect, useRef, useState } from "react";
import { allManifests } from "@components/index";
import type { PendingComponentAction } from "@components/types";
import { api, isTauriRuntime, onTauriEvent } from "./lib/tauri";
import type {
  ApiKeyStatus,
  AssessorOutcome,
  CheckCardData,
  FullGraphResponse,
  LearningPathResponse,
  NotebookPage,
  TutorTurn,
} from "./types/lumen";
import { TopBar, type MainTab } from "./components/TopBar";
import { Sidebar } from "./components/Sidebar";
import { Workspace } from "./components/Workspace";
import { GraphView } from "./components/GraphView";
import { NotesView } from "./components/NotesView";
import { TutorPanel } from "./components/TutorPanel";
import { ApiKeyModal } from "./components/ApiKeyModal";

export const App: React.FC = () => {
  const [activeTab, setActiveTab] = useState<MainTab>("lesson");
  const [theme, setTheme] = useState<"light" | "dark">(() =>
    window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light"
  );
  const [graph, setGraph] = useState<FullGraphResponse | null>(null);
  const [subjectFilter, setSubjectFilter] = useState<string | null>(null);
  const [learningPath, setLearningPath] = useState<LearningPathResponse | null>(null);
  const [lastUpdatedConceptId, setLastUpdatedConceptId] = useState<string | null>(null);
  const [notes, setNotes] = useState<NotebookPage[]>([]);
  const [openComponents, setOpenComponents] = useState<string[]>(["function_plotter"]);
  const [layout, setLayout] = useState<"single" | "split">("single");
  const [pendingAction, setPendingAction] = useState<PendingComponentAction | null>(null);
  const [turns, setTurns] = useState<TutorTurn[]>([]);
  const [isStreaming, setIsStreaming] = useState(false);
  const [apiKeyStatus, setApiKeyStatus] = useState<ApiKeyStatus>({
    configured: false,
    provider: "gemini",
    model: "gemini-2.5-flash",
    source: "none",
    gemini: { configured: false, source: "none" },
    anthropic: { configured: false, source: "none" },
  });
  const [showSettings, setShowSettings] = useState(false);
  const focusConceptRef = useRef<string | null>("gradient-descent");

  useEffect(() => {
    document.documentElement.setAttribute("data-theme", theme);
  }, [theme]);

  const refreshGraph = useCallback(async (subj?: string | null) => {
    if (!isTauriRuntime()) return;
    try {
      const data = await api.getFullGraph(subj ?? null);
      setGraph(data);
    } catch (err) {
      console.error("Failed to load Relate graph:", err);
    }
  }, []);

  const refreshNotes = useCallback(async () => {
    if (!isTauriRuntime()) return;
    try {
      const pages = await api.listNotes();
      setNotes(pages);
    } catch (err) {
      console.error("Failed to load notes:", err);
    }
  }, []);

  // Startup initialization: register manifests, load Relate graph, recall last session & misconceptions
  useEffect(() => {
    if (!isTauriRuntime()) return;

    (async () => {
      try {
        await api.registerComponents(allManifests);
        const [full, pages, keyStat, recall] = await Promise.all([
          api.getFullGraph(null),
          api.listNotes(),
          api.getApiKeyStatus(),
          api.getStartupRecall(),
        ]);
        setGraph(full);
        setNotes(pages);
        setApiKeyStatus(keyStat);
        if (!keyStat.configured) {
          setShowSettings(true);
        }

        // Memory across sessions: greet learner with unresolved misconceptions from Relate!
        const miscLines = recall.unresolved_misconceptions
          .map(
            (m) =>
              `- **${m.root_concept_name}** (\`${m.root_concept_id}\`): *"${m.statement}"*` +
              (m.blocked_concepts.length > 0
                ? ` — currently blocking ${m.blocked_concepts.slice(0, 4).join(", ")}${
                    m.blocked_concepts.length > 4 ? ` +${m.blocked_concepts.length - 4} more` : ""
                  }`
                : "")
          )
          .join("\n");

        const greeting = [
          "Welcome back to **Lumen**. I just read your learner knowledge graph from Relate.",
          recall.last_session
            ? `**Last session (${recall.last_session.id}):** ${recall.last_session.summary}`
            : "",
          miscLines
            ? `**Open misconceptions on your graph:**\n${miscLines}`
            : "All prior misconceptions are resolved!",
          "Ask me to teach any concept (for example, *\"Teach me gradient descent\"*), or pick a node in the **Graph** tab.",
        ]
          .filter(Boolean)
          .join("\n\n");

        setTurns([
          {
            id: "welcome-recall",
            role: "assistant",
            text: greeting,
            tools: [],
            timestamp: new Date().toISOString(),
          },
        ]);
      } catch (err) {
        console.error("Startup init failed:", err);
      }
    })();
  }, []);

  // Subscribe to real-time Rust backend & Relate events
  useEffect(() => {
    const unlisteners: Promise<() => void>[] = [];

    unlisteners.push(
      onTauriEvent<{ text: string }>("agent:delta", ({ text }) => {
        setTurns((prev) => {
          const copy = [...prev];
          const last = copy[copy.length - 1];
          if (last && last.role === "assistant") {
            copy[copy.length - 1] = { ...last, text: last.text + text };
          }
          return copy;
        });
      })
    );

    unlisteners.push(
      onTauriEvent<{
        id: string;
        name: string;
        input: Record<string, unknown>;
        category: "graph" | "component" | "workspace" | "assessor";
      }>("agent:tool_start", (ev) => {
        setTurns((prev) => {
          const copy = [...prev];
          const last = copy[copy.length - 1];
          if (last && last.role === "assistant") {
            copy[copy.length - 1] = {
              ...last,
              tools: [
                ...last.tools,
                { id: ev.id, name: ev.name, category: ev.category, input: ev.input, done: false },
              ],
            };
          }
          return copy;
        });
      })
    );

    unlisteners.push(
      onTauriEvent<{
        id: string;
        name: string;
        output: unknown;
        is_error: boolean;
      }>("agent:tool_result", (ev) => {
        setTurns((prev) => {
          const copy = [...prev];
          const last = copy[copy.length - 1];
          if (last && last.role === "assistant") {
            copy[copy.length - 1] = {
              ...last,
              tools: last.tools.map((t) =>
                t.id === ev.id
                  ? { ...t, output: ev.output, isError: ev.is_error, done: true }
                  : t
              ),
            };
          }
          return copy;
        });
      })
    );

    unlisteners.push(
      onTauriEvent<{
        component_id: string;
        action: string;
        args: Record<string, unknown>;
      }>("agent:component_action", (ev) => {
        setOpenComponents((prev) =>
          prev.includes(ev.component_id) ? prev : [...prev, ev.component_id]
        );
        setActiveTab("lesson");
        setPendingAction({
          id: `${Date.now()}-${Math.random()}`,
          componentId: ev.component_id,
          action: ev.action,
          args: ev.args,
          timestamp: Date.now(),
        });
      })
    );

    unlisteners.push(
      onTauriEvent<{ action: string; component_id?: string; layout?: string }>(
        "agent:workspace_action",
        (ev) => {
          if (ev.action === "open" && ev.component_id) {
            setOpenComponents((prev) =>
              prev.includes(ev.component_id!) ? prev : [...prev, ev.component_id!]
            );
            setActiveTab("lesson");
          } else if (ev.action === "close" && ev.component_id) {
            setOpenComponents((prev) => prev.filter((id) => id !== ev.component_id));
          } else if (ev.action === "layout") {
            if (ev.layout === "graph") setActiveTab("graph");
            else if (ev.layout === "split") {
              setLayout("split");
              setActiveTab("lesson");
            } else {
              setLayout("single");
              setActiveTab("lesson");
            }
          }
        }
      )
    );

    unlisteners.push(
      onTauriEvent<CheckCardData>("agent:check_question", (card) => {
        setTurns((prev) => {
          const copy = [...prev];
          const last = copy[copy.length - 1];
          if (last && last.role === "assistant") {
            copy[copy.length - 1] = { ...last, checkCard: card };
          }
          return copy;
        });
      })
    );

    unlisteners.push(
      onTauriEvent<LearningPathResponse>("graph:learning_path", (path) => {
        setLearningPath(path);
      })
    );

    unlisteners.push(
      onTauriEvent<{ reason: string; concept_id?: string }>("graph:updated", (ev) => {
        if (ev.concept_id) setLastUpdatedConceptId(ev.concept_id);
        refreshGraph(subjectFilter);
      })
    );

    unlisteners.push(
      onTauriEvent<AssessorOutcome>("agent:assessor_event", (outcome) => {
        setTurns((prev) => {
          const copy = [...prev];
          const last = copy[copy.length - 1];
          if (last) {
            copy[copy.length - 1] = { ...last, assessorNote: outcome };
          }
          return copy;
        });
      })
    );

    unlisteners.push(
      onTauriEvent("notes:updated", () => {
        refreshNotes();
      })
    );

    unlisteners.push(
      onTauriEvent("agent:done", () => {
        setIsStreaming(false);
      })
    );

    unlisteners.push(
      onTauriEvent<{ error: string }>("agent:error", ({ error }) => {
        setIsStreaming(false);
        setTurns((prev) => [
          ...prev,
          {
            id: `err-${Date.now()}`,
            role: "system",
            text: `**Error:** ${error}`,
            tools: [],
            timestamp: new Date().toISOString(),
          },
        ]);
      })
    );

    return () => {
      unlisteners.forEach((p) => p.then((fn) => fn()));
    };
  }, [refreshGraph, refreshNotes, subjectFilter]);

  const handleSendMessage = useCallback(
    async (text: string) => {
      if (!apiKeyStatus.configured) {
        setShowSettings(true);
        return;
      }
      const now = new Date().toISOString();
      setTurns((prev) => [
        ...prev,
        { id: `u-${Date.now()}`, role: "user", text, tools: [], timestamp: now },
        { id: `a-${Date.now() + 1}`, role: "assistant", text: "", tools: [], timestamp: now },
      ]);
      setIsStreaming(true);
      try {
        await api.sendTutorMessage(text, focusConceptRef.current);
      } catch (err) {
        setIsStreaming(false);
        console.error(err);
      }
    },
    [apiKeyStatus.configured]
  );

  const handleSubmitCheck = useCallback(
    async (card: CheckCardData, answer: string): Promise<AssessorOutcome | null> => {
      // Grading happens in the Rust Assessor; the UI only displays its verdict.
      let outcome: AssessorOutcome | null = null;
      try {
        outcome = await api.submitCheckAnswer({
          concept_id: card.concept_id,
          prompt: card.prompt,
          kind: card.kind,
          options: card.options,
          expected_answer: card.expected_answer,
          answer_given: answer,
          misconception_hint: card.misconception_hint,
        });
      } catch (err) {
        console.error("Assessor submission failed:", err);
      }
      // Tell the tutor exactly what the Assessor already wrote, so it doesn't record it twice.
      const mastery = outcome ? `${Math.round(outcome.new_mastery * 100)}%` : "";
      const verdict = !outcome
        ? "the Assessor could not record it, so nothing was saved in Relate"
        : !outcome.graded
          ? `not auto-graded: the Check is logged but mastery is unchanged at ${mastery}; please judge it yourself`
          : outcome.correct
            ? `Assessor marked correct and already updated mastery to ${mastery}`
            : `Assessor marked incorrect and already updated mastery to ${mastery}${
                outcome.misconception_recorded
                  ? ` and recorded misconception \`${outcome.misconception_recorded}\``
                  : ""
              }`;
      void handleSendMessage(
        `My answer to the check on \`${card.concept_id}\` is: "${answer}" (${verdict}).`
      );
      return outcome;
    },
    [handleSendMessage]
  );

  const handleStateChange = useCallback(
    (componentId: string, state: Record<string, unknown>) => {
      if (!isTauriRuntime()) return;
      api.reportComponentState(componentId, state).catch(() => {});
    },
    []
  );

  const handleEmitEvent = useCallback(
    (componentId: string, event: string, payload: Record<string, unknown>) => {
      if (!isTauriRuntime()) return;
      api.reportInteractionEvent(componentId, event, payload).catch(() => {});
    },
    []
  );

  return (
    <div className="app-shell">
      <TopBar
        activeTab={activeTab}
        onTabChange={setActiveTab}
        theme={theme}
        onToggleTheme={() => setTheme((t) => (t === "light" ? "dark" : "light"))}
        onOpenSettings={() => setShowSettings(true)}
        apiKeyConfigured={apiKeyStatus.configured}
        onResetStore={async () => {
          const fresh = await api.resetGraphStore();
          setGraph(fresh);
          setLearningPath(null);
        }}
      />

      <div className="main-grid">
        <Sidebar
          graph={graph}
          subjectFilter={subjectFilter}
          onSelectSubject={(subj) => {
            setSubjectFilter(subj);
            refreshGraph(subj);
            setActiveTab("graph");
          }}
          openComponents={openComponents}
          onToggleComponent={(cid) => {
            setOpenComponents((prev) =>
              prev.includes(cid) ? prev.filter((x) => x !== cid) : [...prev, cid]
            );
            setActiveTab("lesson");
          }}
          onAskSessionRecall={(sid, summary) => {
            handleSendMessage(
              `Let's follow up on session ${sid} ("${summary}"). What should we check next?`
            );
          }}
        />

        <main className="center-pane">
          {activeTab === "lesson" && (
            <Workspace
              openComponents={openComponents}
              layout={layout}
              onLayoutChange={setLayout}
              onOpenComponent={(id) =>
                setOpenComponents((prev) => (prev.includes(id) ? prev : [...prev, id]))
              }
              pendingAction={pendingAction}
              onActionHandled={() => setPendingAction(null)}
              onStateChange={handleStateChange}
              onEmitEvent={handleEmitEvent}
            />
          )}

          {activeTab === "graph" && (
            <GraphView
              graph={graph}
              learningPath={learningPath}
              subjectFilter={subjectFilter}
              onSubjectFilterChange={(subj) => {
                setSubjectFilter(subj);
                refreshGraph(subj);
              }}
              onSelectLearningPath={async (targetId) => {
                const path = await api.getLearningPath(targetId);
                setLearningPath(path);
              }}
              onClearLearningPath={() => setLearningPath(null)}
              onTeachConcept={(cid, cname) => {
                focusConceptRef.current = cid;
                setActiveTab("lesson");
                handleSendMessage(`Teach me ${cname} (\`${cid}\`).`);
              }}
              lastUpdatedConceptId={lastUpdatedConceptId}
            />
          )}

          {activeTab === "notes" && (
            <NotesView notes={notes} onRefresh={refreshNotes} />
          )}
        </main>

        <TutorPanel
          turns={turns}
          isStreaming={isStreaming}
          onSendMessage={handleSendMessage}
          onSubmitCheck={handleSubmitCheck}
        />
      </div>

      {showSettings && (
        <ApiKeyModal
          status={apiKeyStatus}
          storePath={graph?.store_path ?? "data/learner.rl"}
          onSave={async (provider, key) => {
            await api.saveApiKey(provider, key);
            setApiKeyStatus(await api.getApiKeyStatus());
          }}
          onDelete={async (provider) => {
            await api.deleteApiKey(provider);
            setApiKeyStatus(await api.getApiKeyStatus());
          }}
          onSelectProvider={async (provider) => {
            await api.setActiveProvider(provider);
            setApiKeyStatus(await api.getApiKeyStatus());
          }}
          onClose={() => setShowSettings(false)}
        />
      )}
    </div>
  );
};

export default App;

import React from "react";
import { BookOpen, Network, FileText, Settings, Sun, Moon, RotateCcw } from "lucide-react";

export type MainTab = "lesson" | "graph" | "notes";

interface TopBarProps {
  activeTab: MainTab;
  onTabChange: (tab: MainTab) => void;
  theme: "light" | "dark";
  onToggleTheme: () => void;
  onOpenSettings: () => void;
  onResetStore: () => void;
  apiKeyConfigured: boolean;
}

export const TopBar: React.FC<TopBarProps> = ({
  activeTab,
  onTabChange,
  theme,
  onToggleTheme,
  onOpenSettings,
  onResetStore,
  apiKeyConfigured,
}) => {
  return (
    <header className="topbar">
      <div className="brand">
        <div className="brand-mark" />
        <span className="brand-name">Lumen</span>
        <span className="brand-sub">Relate Knowledge Graph</span>
      </div>

      <nav className="nav-tabs" aria-label="Workspace views">
        <button
          type="button"
          className={`nav-tab ${activeTab === "lesson" ? "active" : ""}`}
          onClick={() => onTabChange("lesson")}
        >
          <BookOpen size={15} />
          Lesson
        </button>
        <button
          type="button"
          className={`nav-tab ${activeTab === "graph" ? "active" : ""}`}
          onClick={() => onTabChange("graph")}
        >
          <Network size={15} />
          Graph
        </button>
        <button
          type="button"
          className={`nav-tab ${activeTab === "notes" ? "active" : ""}`}
          onClick={() => onTabChange("notes")}
        >
          <FileText size={15} />
          Notes
        </button>
      </nav>

      <div className="topbar-actions">
        <button
          type="button"
          className="icon-btn"
          title="Reset graph to seeded learner state"
          onClick={onResetStore}
        >
          <RotateCcw size={15} />
        </button>
        <button
          type="button"
          className="icon-btn"
          title={`Switch to ${theme === "light" ? "dark" : "light"} theme`}
          onClick={onToggleTheme}
        >
          {theme === "light" ? <Moon size={15} /> : <Sun size={15} />}
        </button>
        <button
          type="button"
          className="icon-btn"
          title={apiKeyConfigured ? "Settings (API key configured)" : "Set Anthropic API key"}
          style={!apiKeyConfigured ? { borderColor: "var(--accent-warm)", color: "var(--accent-warm)" } : undefined}
          onClick={onOpenSettings}
        >
          <Settings size={15} />
        </button>
      </div>
    </header>
  );
};

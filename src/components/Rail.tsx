import React from "react";
import { BookOpen, KeyRound, Moon, NotebookPen, Orbit, RotateCcw, Sun } from "lucide-react";

export type View = "map" | "lesson" | "notes";

interface RailProps {
  view: View;
  onView: (v: View) => void;
  theme: "night" | "day";
  onToggleTheme: () => void;
  onOpenSettings: () => void;
  onReset?: () => void;
  keyConfigured: boolean;
  lessonActive: boolean;
}

/** The left rail: where you are, and the few things you can change about the app. */
export const Rail: React.FC<RailProps> = ({
  view,
  onView,
  theme,
  onToggleTheme,
  onOpenSettings,
  onReset,
  keyConfigured,
  lessonActive,
}) => {
  const item = (v: View, label: string, Icon: typeof Orbit) => (
    <button
      type="button"
      className={`rail-item ${view === v ? "is-on" : ""}`}
      aria-current={view === v ? "page" : undefined}
      onClick={() => onView(v)}
    >
      <Icon size={20} strokeWidth={1.6} />
      <span>{label}</span>
      {v === "lesson" && lessonActive && view !== "lesson" && <i className="rail-live" aria-label="in progress" />}
    </button>
  );

  return (
    <nav className="rail" aria-label="Lumen">
      <div className="mark" title="Lumen">
        <LumenMark />
      </div>
      {item("map", "Map", Orbit)}
      {item("lesson", "Lesson", BookOpen)}
      {item("notes", "Notes", NotebookPen)}

      <div className="rail-foot">
        {onReset && (
          <button type="button" className="rail-icon" onClick={onReset} title="Restore the seeded learner">
            <RotateCcw size={17} strokeWidth={1.6} />
          </button>
        )}
        <button
          type="button"
          className="rail-icon"
          onClick={onToggleTheme}
          title={theme === "night" ? "Switch to daylight" : "Switch to night"}
          aria-label={theme === "night" ? "Switch to daylight" : "Switch to night"}
        >
          {theme === "night" ? <Sun size={17} strokeWidth={1.6} /> : <Moon size={17} strokeWidth={1.6} />}
        </button>
        <button
          type="button"
          className={`rail-icon ${keyConfigured ? "" : "needs-key"}`}
          onClick={onOpenSettings}
          title={keyConfigured ? "Model and API key" : "Add an API key to start teaching"}
          aria-label="Model and API key"
        >
          <KeyRound size={17} strokeWidth={1.6} />
        </button>
      </div>
    </nav>
  );
};

/** A filament inside a bulb's glow: the mark is the idea of the product. */
const LumenMark: React.FC = () => (
  <svg width="34" height="34" viewBox="0 0 34 34" aria-hidden="true">
    <defs>
      <radialGradient id="lm-glow" cx="50%" cy="50%" r="50%">
        <stop offset="0" stopColor="var(--k5000)" stopOpacity="0.9" />
        <stop offset="0.45" stopColor="var(--k2500)" stopOpacity="0.35" />
        <stop offset="1" stopColor="var(--k1000)" stopOpacity="0" />
      </radialGradient>
    </defs>
    <circle cx="17" cy="17" r="16" fill="url(#lm-glow)" />
    <path
      d="M10.5 20.5c1.6-5 3-5 3.9-2.4.9 2.6 2.3 2.6 3.2 0 .9-2.6 2.3-2.6 3.2 0 .6 1.6 1.2 2.4 2.7 2.4"
      fill="none"
      stroke="var(--k6500)"
      strokeWidth="1.6"
      strokeLinecap="round"
    />
  </svg>
);

import React from "react";
import { BookOpen, NotebookPen, Orbit, Palette, Plus, Search, Settings } from "lucide-react";

import type { Plugin } from "../lib/plugins/file";
import { PLUGIN_ICONS } from "./pluginIcons";

export type Room = "map" | "lesson" | "notes";
/** One of Lumen's own rooms, or a plugin's. */
export type View = Room | `plugin:${string}`;

/** More plugin rooms than this and the rail runs out of height: the rest are in Ctrl+K. */
const MOST_ROOMS = 3;

interface RailProps {
  view: View;
  onView: (v: View) => void;
  onNewLesson: () => void;
  /** The tutor is writing, so a new lesson has to wait. */
  busy: boolean;
  onOpenThemes: () => void;
  onOpenSettings: () => void;
  onOpenPalette: () => void;
  keyConfigured: boolean;
  lessonActive: boolean;
  /** Running plugins with a room of their own. */
  plugins: Plugin[];
  /** Suggested note changes nobody has looked at yet. */
  waiting: number;
  preview: boolean;
  /** The browser preview's own menu (dataset, reset, demo tutor); preview only. */
  previewMenu?: React.ReactNode;
}

const VIEWS: { id: Room; label: string; Icon: typeof Orbit; key: string }[] = [
  { id: "map", label: "Map", Icon: Orbit, key: "1" },
  { id: "lesson", label: "Lesson", Icon: BookOpen, key: "2" },
  { id: "notes", label: "Notes", Icon: NotebookPen, key: "3" },
];

/** The left rail: where you are, and the few things you can change about the app. */
export const Rail: React.FC<RailProps> = ({
  view,
  onView,
  onNewLesson,
  busy,
  onOpenThemes,
  onOpenSettings,
  onOpenPalette,
  keyConfigured,
  lessonActive,
  plugins,
  waiting,
  preview,
  previewMenu,
}) => {
  const rooms = plugins.filter((p) => p.room);
  const shown = rooms.slice(0, MOST_ROOMS);
  // The one you are in is always there, in the last place if need be.
  const here = rooms.find((p) => view === `plugin:${p.id}`);
  if (here && !shown.includes(here)) shown[MOST_ROOMS - 1] = here;
  const index = [...VIEWS.map((v) => v.id as View), ...shown.map((p) => `plugin:${p.id}` as const)].indexOf(view);

  return (
    <nav className="rail" aria-label="Lumen">
      <div className="mark" title="Lumen">
        <LumenMark />
      </div>

      <button
        type="button"
        className="rail-new"
        onClick={onNewLesson}
        disabled={busy}
        title={busy ? "Lumen is still writing" : "New lesson  Ctrl+Shift+L"}
        aria-label="New lesson"
      >
        <Plus size={20} strokeWidth={1.8} />
      </button>

      <div className="rail-items" style={{ ["--i" as string]: index }}>
        {/* One filament marks where you are; it slides when you move. */}
        <span className="rail-filament" aria-hidden="true" />
        {VIEWS.map(({ id, label, Icon, key }) => (
          <button
            key={id}
            type="button"
            className={`rail-item ${view === id ? "is-on" : ""}`}
            aria-current={view === id ? "page" : undefined}
            onClick={() => onView(id)}
            title={`${label}  Ctrl+${key}`}
          >
            <Icon size={19} strokeWidth={1.5} />
            <span>{label}</span>
            {id === "lesson" && lessonActive && view !== "lesson" && (
              <i className="rail-live" aria-label="in progress" />
            )}
            {id === "notes" && waiting > 0 && view !== "notes" && (
              <i className="rail-live" role="img" aria-label={`${waiting} suggested ${waiting === 1 ? "change" : "changes"} to look at`} />
            )}
          </button>
        ))}
        {shown.map((p) => {
          const Icon = PLUGIN_ICONS[p.room!.icon];
          const on = p === here;
          return (
            <button
              key={p.id}
              type="button"
              className={`rail-item ${on ? "is-on" : ""}`}
              aria-current={on ? "page" : undefined}
              onClick={() => onView(`plugin:${p.id}`)}
              title={`${p.name}, a plugin by ${p.by}`}
            >
              <Icon size={19} strokeWidth={1.5} />
              <span>{p.room!.name}</span>
            </button>
          );
        })}
      </div>

      <div className="rail-foot">
        <button
          type="button"
          className="rail-icon"
          onClick={onOpenPalette}
          title="Find an idea  Ctrl+K"
          aria-label="Find an idea"
        >
          <Search size={16} strokeWidth={1.6} />
        </button>
        <button type="button" className="rail-icon" onClick={onOpenThemes} title="Themes" aria-label="Themes">
          <Palette size={16} strokeWidth={1.6} />
        </button>
        <button
          type="button"
          className={`rail-icon ${keyConfigured ? "" : "needs-key"}`}
          onClick={onOpenSettings}
          title={keyConfigured ? "Settings  Ctrl+," : "Set up a model to start teaching"}
          aria-label="Settings"
        >
          <Settings size={16} strokeWidth={1.6} />
        </button>
        {preview && previewMenu}
      </div>
    </nav>
  );
};

/** A filament inside a bulb's glow: the mark is the idea of the product. */
export const LumenMark: React.FC<{ size?: number }> = ({ size = 34 }) => (
  <svg width={size} height={size} viewBox="0 0 34 34" aria-hidden="true" className="mark-svg">
    <defs>
      <radialGradient id="lm-glow" cx="50%" cy="50%" r="50%">
        <stop offset="0" stopColor="var(--k5000)" stopOpacity="0.9" />
        <stop offset="0.45" stopColor="var(--k2500)" stopOpacity="0.35" />
        <stop offset="1" stopColor="var(--k1000)" stopOpacity="0" />
      </radialGradient>
    </defs>
    <circle className="mark-glow" cx="17" cy="17" r="16" fill="url(#lm-glow)" />
    <path
      className="mark-filament"
      d="M10.5 20.5c1.6-5 3-5 3.9-2.4.9 2.6 2.3 2.6 3.2 0 .9-2.6 2.3-2.6 3.2 0 .6 1.6 1.2 2.4 2.7 2.4"
      fill="none"
      stroke="var(--k6500)"
      strokeWidth="1.6"
      strokeLinecap="round"
      pathLength={1}
    />
  </svg>
);

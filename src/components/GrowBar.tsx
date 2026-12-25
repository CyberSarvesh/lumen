import React from "react";
import { Pause, Play, RotateCcw, X } from "lucide-react";
import { dayLabel, type Growth } from "../lib/growth";

interface GrowBarProps {
  growth: Growth;
  /** Steps shown so far; one past the last is today. */
  at: number;
  playing: boolean;
  onSeek: (at: number) => void;
  onPlay: (playing: boolean) => void;
  onClose: () => void;
}

/** Plays the map's history in place of the question box. */
export const GrowBar: React.FC<GrowBarProps> = ({ growth, at, playing, onSeek, onPlay, onClose }) => {
  const last = growth.steps.length + 1;
  const today = at >= last;
  const step = growth.steps[Math.min(at, growth.steps.length) - 1];
  const day = today ? "Today" : dayLabel((step ?? growth.steps[0]).at);
  const what = today
    ? "Your map as it stands, with what has faded since."
    : step
      ? `${step.name}, ${Math.round(step.mastery * 100)}% understood`
      : "Before your first idea was lit.";
  return (
    <div className="grow" role="group" aria-label="Your map growing">
      <button
        type="button"
        className="grow-play"
        autoFocus
        onClick={() => (today ? (onSeek(0), onPlay(true)) : onPlay(!playing))}
        aria-label={today ? "Play again" : playing ? "Pause" : "Play"}
      >
        {today ? <RotateCcw size={17} /> : playing ? <Pause size={17} /> : <Play size={17} />}
      </button>
      <div className="grow-body">
        <p>
          <strong>{day}</strong>
          <span>{what}</span>
        </p>
        <input
          type="range"
          min={0}
          max={last}
          value={at}
          style={{ ["--fill" as string]: `${(at / last) * 100}%` }}
          onChange={(e) => {
            onPlay(false);
            onSeek(Number(e.target.value));
          }}
          aria-label="Moment in your map's history"
          aria-valuetext={`${day}. ${what}`}
        />
      </div>
      <button type="button" className="icon-btn" onClick={onClose} aria-label="Close" title="Close  (Esc)">
        <X size={15} />
      </button>
    </div>
  );
};

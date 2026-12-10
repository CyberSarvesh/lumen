// Shared by every live drawing: the animation loop and the play bar.

import React, { createContext, useContext, useEffect, useRef, useState } from "react";

/**
 * Whether the drawing is on screen. A live drawing far down a reply would
 * otherwise run unseen and be finished by the time the learner scrolls to it.
 */
export const InViewContext = createContext(true);
export const useInView = () => useContext(InViewContext);

/** Tracks whether `ref` is on screen; true where IntersectionObserver is missing (tests). */
export function useOnScreen(ref: React.RefObject<Element | null>) {
  const [on, setOn] = useState(typeof IntersectionObserver === "undefined");
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(([e]) => setOn(e.isIntersecting), { threshold: 0.25 });
    io.observe(el);
    return () => io.disconnect();
  }, [ref]);
  return on;
}
import { Pause, Play, RotateCcw } from "lucide-react";

/** Calls `tick(realSeconds)` every frame while `active`. Seconds are clamped so a stalled tab doesn't jump. */
export function useLoop(active: boolean, tick: (seconds: number) => void) {
  const cb = useRef(tick);
  cb.current = tick;
  const inView = useInView();
  const on = active && inView;
  useEffect(() => {
    if (!on) return;
    let raf = 0;
    let last = performance.now();
    const frame = (now: number) => {
      const dt = Math.max(0, Math.min(0.05, (now - last) / 1000));
      last = now;
      cb.current(dt);
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [on]);
}

export const prefersReducedMotion = () => typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;

export const PlayBar: React.FC<{
  running: boolean;
  done?: boolean;
  onToggle: () => void;
  onReset: () => void;
  speed?: number;
  speeds?: number[];
  onSpeed?: (v: number) => void;
  speedLabel?: string;
  status?: React.ReactNode;
  children?: React.ReactNode;
}> = ({ running, done, onToggle, onReset, speed, speeds = [0.25, 0.5, 1, 2, 4], onSpeed, speedLabel = "Speed", status, children }) => (
  <div className="lv-sim-bar">
    <button type="button" className="btn lv-sim-btn" onClick={onToggle} aria-label={running ? "Pause" : "Play"}>
      {running ? <Pause size={14} /> : <Play size={14} />} {running ? "Pause" : done ? "Replay" : "Play"}
    </button>
    <button type="button" className="btn lv-sim-btn" onClick={onReset} aria-label="Reset">
      <RotateCcw size={14} /> Reset
    </button>
    {onSpeed && speed !== undefined && (
      <label className="lv-sim-speed">
        {speedLabel}
        <select value={speed} onChange={(e) => onSpeed(Number(e.target.value))}>
          {speeds.map((v) => (
            <option key={v} value={v}>
              {v}×
            </option>
          ))}
        </select>
      </label>
    )}
    {children}
    {status && <span className="lv-sim-time">{status}</span>}
  </div>
);

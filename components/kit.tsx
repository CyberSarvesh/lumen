// What most instruments share: the card, taking the tutor's actions, a slider
// that reports from the keyboard too, and an animation loop.
import React, { useCallback, useEffect, useRef, useState } from "react";
import { describeAction } from "@/lib/shown";
import { subjectShort } from "@/lib/subjects";
import { rangeFill } from "./rangeFill";
import type { ComponentManifest, ComponentProps } from "./types";

export type Args = Record<string, unknown>;
/** What an action does to the state. `instant` when a reopened lesson is put back as it was: go straight to how it ended. */
export type Act<S> = (state: S, action: string, args: Args, instant: boolean) => S;

/** The state of an instrument, changed by the learner (`does`) and by the tutor through the same `act`. */
export function useInstrument<S>({ manifest, pendingAction, onActionHandled }: ComponentProps, start: () => S, act: Act<S>) {
  const [state, setState] = useState<S>(start);
  const [badge, setBadge] = useState<string | null>(null);
  const latest = useRef(state);
  latest.current = state;

  useEffect(() => {
    if (!pendingAction || pendingAction.componentId !== manifest.id) return;
    const { action, args, id, replay, quiet } = pendingAction;
    const next = act(latest.current, action, args, !!replay);
    if (next !== latest.current) {
      latest.current = next;
      setState(next);
      if (!replay && !quiet) setBadge(`Tutor ${describeAction(action, args)}`);
    }
    onActionHandled(id);
  }, [pendingAction, manifest.id, onActionHandled, act]);

  useEffect(() => {
    if (!badge) return;
    const id = setTimeout(() => setBadge(null), 1800);
    return () => clearTimeout(id);
  }, [badge]);

  const does = useCallback((action: string, args: Args = {}) => setState((s) => act(s, action, args, false)), [act]);
  return { state, setState, latest, does, badge };
}

/** Calls `tick` with the seconds since the last frame, while `on`. */
export function useFrames(on: boolean, tick: (dt: number) => void) {
  const fn = useRef(tick);
  fn.current = tick;
  useEffect(() => {
    if (!on) return;
    let last = performance.now();
    let id = requestAnimationFrame(function frame(now) {
      const dt = Math.min(0.1, Math.max(0, now - last) / 1000);
      last = now;
      id = requestAnimationFrame(frame);
      fn.current(dt);
    });
    return () => cancelAnimationFrame(id);
  }, [on]);
}

export const Card: React.FC<{ manifest: ComponentManifest; badge: string | null; note: string | null; toolbar?: React.ReactNode; controls?: React.ReactNode; children: React.ReactNode }> = ({
  manifest,
  badge,
  note,
  toolbar,
  controls,
  children,
}) => (
  <div className="component-card">
    <div className="component-header">
      <div>
        <span className={`subject-pill subject-${manifest.subject}`}>{subjectShort(manifest.subject)}</span>
        <h3>{manifest.title}</h3>
      </div>
      {badge && <span className="tutor-cursor-badge">✦ {badge}</span>}
    </div>
    {toolbar && <div className="component-toolbar">{toolbar}</div>}
    <div className="kit-stage">{children}</div>
    <div className="component-controls">
      {controls}
      {note && <p className="kit-note">{note}</p>}
    </div>
  </div>
);

export const Slider: React.FC<{
  label: string;
  says: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  onChange: (v: number) => void;
  /** Let go of, or moved by a key. */
  onSettled?: () => void;
}> = ({ label, says, value, min, max, step = 1, onChange, onSettled }) => (
  <div className="slider-group">
    <label>
      {label} <span className="mono">{says}</span>
    </label>
    <input
      type="range"
      min={min}
      max={max}
      step={step}
      value={value}
      style={rangeFill(value, min, max)}
      onChange={(e) => onChange(Number(e.target.value))}
      onPointerUp={onSettled}
      onKeyUp={(e) => /^(Arrow|Page|Home|End)/.test(e.key) && onSettled?.()}
      aria-label={label}
      aria-valuetext={says}
    />
  </div>
);

export const Choice: React.FC<{ on: boolean; onClick: () => void; children: React.ReactNode }> = ({ on, onClick, children }) => (
  <button type="button" className={`chip-btn${on ? " active" : ""}`} aria-pressed={on} onClick={onClick}>
    {children}
  </button>
);

export const Readout: React.FC<{ label: string; warm?: boolean; children: React.ReactNode }> = ({ label, warm, children }) => (
  <div className={`readout-box${warm ? " warm" : ""}`}>
    <span className="readout-label">{label}</span>
    <span className="readout-value mono">{children}</span>
  </div>
);

/** A number from an action's arguments, kept in range. Null if it isn't one. */
export function num(v: unknown, lo: number, hi: number): number | null {
  const n = typeof v === "number" ? v : typeof v === "string" && v.trim() ? Number(v) : NaN;
  return Number.isFinite(n) ? Math.max(lo, Math.min(hi, n)) : null;
}

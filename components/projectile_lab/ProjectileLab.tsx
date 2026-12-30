import React, { useEffect, useRef, useState } from "react";
import type { ComponentProps } from "../types";
import { rangeFill, settles } from "../rangeFill";
import { Graph, Scene } from "./drawing/Scene";
import { act, asReplayed, at, flight, LIMITS, PLACES, start, type State } from "./model";

/** One decimal, without "-0.0" at the top of the arc. */
const speed1 = (v: number) => (Math.abs(v) < 0.05 ? 0 : v).toFixed(1);

const ProjectileLab: React.FC<ComponentProps> = ({ manifest, pendingAction, onActionHandled, onStateChange, onEmitEvent }) => {
  const [state, setState] = useState<State>(start);
  const [tutorCursor, setTutorCursor] = useState<string | null>(null);
  const stateRef = useRef(state);
  stateRef.current = state;
  const { shot, ghost, t, playing, note } = state;
  const f = flight(shot);
  // Long flights (the Moon) play faster, so no launch takes more than 6 s.
  const rate = Math.max(1, f.time / 6);

  useEffect(() => {
    if (!playing) return;
    let id = 0;
    let last = performance.now();
    const tick = (now: number) => {
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      setState((s) => {
        if (!s.playing) return s;
        const end = flight(s.shot).time;
        const next = Math.min(end, s.t + dt * Math.max(1, end / 6));
        return { ...s, t: next, playing: next < end };
      });
      id = requestAnimationFrame(tick);
    };
    id = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(id);
  }, [playing]);

  // Report when something settles, not on every frame of a flight.
  useEffect(() => {
    const s = stateRef.current;
    const fl = flight(s.shot);
    const now = at(s.shot, s.t);
    const two = (v: number) => Number(v.toFixed(2));
    onStateChange(manifest.id, {
      ...s.shot,
      playing: s.playing,
      t: two(s.t),
      x: two(now.x),
      y: two(now.y),
      vx: two(now.vx),
      vy: two(now.vy),
      flightTime: two(fl.time),
      range: two(fl.range),
      peak: two(fl.peak),
      tPeak: two(fl.tPeak),
      comparingWith: s.ghost ? { ...s.ghost, range: two(flight(s.ghost).range), flightTime: two(flight(s.ghost).time) } : null,
    });
  }, [shot, ghost, playing, manifest.id, onStateChange, playing ? 0 : t]);

  useEffect(() => {
    if (!pendingAction || pendingAction.componentId !== manifest.id) return;
    const { action, args, id, replay } = pendingAction;
    const next = act(stateRef.current, replay ? asReplayed(action) : action, args);
    if (next !== stateRef.current) {
      stateRef.current = next;
      setState(next);
      if (!replay) {
        setTutorCursor(`Tutor: ${action.replace(/_/g, " ")}`);
        setTimeout(() => setTutorCursor(null), 1800);
      }
    }
    onActionHandled(id);
  }, [pendingAction, manifest.id, onActionHandled]);

  const does = (action: string, args: Record<string, unknown> = {}) => setState((s) => act(s, action, args));
  const now = at(shot, t);
  const landed = t >= f.time;

  const slider = (key: "speed" | "angle" | "height", label: string, unit: string) => (
    <div className="slider-group">
      <label>
        {label} <span className="mono">{`${shot[key]} ${unit}`}</span>
      </label>
      <input
        type="range"
        min={LIMITS[key][0]}
        max={LIMITS[key][1]}
        step={1}
        value={shot[key]}
        style={rangeFill(shot[key], LIMITS[key][0], LIMITS[key][1])}
        onChange={(e) => does("set_launch", { [key]: Number(e.target.value) })}
        {...settles(() => onEmitEvent(manifest.id, "param_changed", { [key]: stateRef.current.shot[key] }))}
        aria-label={`${label} in ${unit}`}
      />
    </div>
  );

  return (
    <div className="component-card mx">
      <div className="component-header">
        <div>
          <span className="subject-pill subject-physics">Physics</span>
          <h3>{manifest.title}</h3>
        </div>
        {tutorCursor && <span className="tutor-cursor-badge">✦ {tutorCursor}</span>}
      </div>

      <div className="component-toolbar">
        <div className="preset-row">
          <button
            type="button"
            className="btn-primary-sm"
            onClick={() => {
              if (playing) return does("pause");
              if (t > 0 && !landed) return setState((s) => ({ ...s, playing: true }));
              does("launch");
              onEmitEvent(manifest.id, "launched", { ...shot });
            }}
          >
            {playing ? "Pause" : landed ? "Launch again" : t > 0 ? "Resume" : "Launch"}
          </button>
          <button type="button" className="btn-ghost-sm" onClick={() => does("seek", { time: f.tPeak })}>
            Freeze at the top
          </button>
          <button type="button" className="btn-ghost-sm" onClick={() => does(ghost ? "clear_comparison" : "compare")}>
            {ghost ? "Stop comparing" : "Compare from here"}
          </button>
        </div>
        <div className="preset-row">
          {(Object.keys(PLACES) as (keyof typeof PLACES)[]).map((place) => (
            <button key={place} type="button" className={`chip-btn${shot.g === PLACES[place] ? " active" : ""}`} aria-pressed={shot.g === PLACES[place]} onClick={() => does("set_gravity", { g: place })}>
              {place[0].toUpperCase() + place.slice(1)}
            </button>
          ))}
        </div>
      </div>

      <div className="mx-stage">
        <Scene state={state} />
        <div className="mx-graphs">
          <Graph state={state} of="y" label="Height (m)" />
          <Graph state={state} of="vy" label="Vertical speed (m/s)" />
        </div>
      </div>

      <div className="component-controls">
        {slider("speed", "Speed", "m/s")}
        {slider("angle", "Angle", "°")}
        {slider("height", "Launch height", "m")}
        <div className="readout-grid three-col mx-readouts">
          <div className="readout-box">
            <span className="readout-label">Time</span>
            <span className="readout-value mono">
              {Math.min(t, f.time).toFixed(2)} / {f.time.toFixed(2)} s
            </span>
          </div>
          <div className="readout-box">
            <span className="readout-label">Across, steady</span>
            <span className="readout-value mono">{speed1(now.vx)} m/s</span>
          </div>
          <div className="readout-box warm">
            <span className="readout-label">Up (+) or down</span>
            <span className="readout-value mono">{speed1(now.vy)} m/s</span>
          </div>
        </div>
        <p className="mx-foot">
          No air resistance. g = {shot.g} m/s²{rate > 1.05 ? `, played ${rate.toFixed(1)}× faster` : ""}.
        </p>
        {note && <p className="mx-note">{note}</p>}
      </div>
    </div>
  );
};

export default ProjectileLab;

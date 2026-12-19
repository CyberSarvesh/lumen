import React, { useEffect, useRef, useState } from "react";
import type { ComponentProps } from "../types";
import { CellDiagram } from "./drawing/CellDiagram";
import { act, asReplayed, findPart, partsIn, start, type State } from "./model";

const CellExplorer: React.FC<ComponentProps> = ({ manifest, pendingAction, onActionHandled, onStateChange, onEmitEvent }) => {
  const [state, setState] = useState<State>(start);
  const [tutorCursor, setTutorCursor] = useState<string | null>(null);
  const stateRef = useRef(state);
  stateRef.current = state;

  useEffect(() => {
    const { cell, selected, lit, target, result } = state;
    onStateChange(manifest.id, { cell, selected, lit, target, result });
  }, [state, manifest.id, onStateChange]);

  useEffect(() => {
    if (!pendingAction || pendingAction.componentId !== manifest.id) return;
    const { action, args, id } = pendingAction;
    const next = act(stateRef.current, pendingAction.replay ? asReplayed(action) : action, args);
    if (next !== stateRef.current) {
      stateRef.current = next;
      setState(next);
      if (!pendingAction.replay) setTutorCursor(action === "ask_to_find" ? "Tutor asked you to find a part" : `Tutor: ${action.replace(/_/g, " ")}`);
      setTimeout(() => setTutorCursor(null), 1800);
    }
    onActionHandled(id);
  }, [pendingAction, manifest.id, onActionHandled]);

  const pick = (part: string) => {
    const guessing = !!state.target;
    const next = act(state, guessing ? "guess" : "select_part", { part });
    setState(next);
    onEmitEvent(manifest.id, guessing ? "guess_made" : "part_picked", { part, result: next.result });
  };
  const does = (action: string, args: Record<string, unknown> = {}) => setState(act(state, action, args));

  const chosen = state.selected ? findPart(state.selected) : null;
  const wanted = state.target ? findPart(state.target) : null;
  const unique = partsIn(state.cell).filter((p) => p.cells.length === 1);

  return (
    <div className="component-card cx">
      <div className="component-header">
        <div>
          <span className="subject-pill subject-biology">Biology</span>
          <h3>{manifest.title}</h3>
        </div>
        {tutorCursor && <span className="tutor-cursor-badge">✦ {tutorCursor}</span>}
      </div>

      <div className="component-toolbar">
        <div className="preset-row">
          {(["animal", "plant"] as const).map((cell) => (
            <button key={cell} type="button" className={`chip-btn${state.cell === cell ? " active" : ""}`} aria-pressed={state.cell === cell} onClick={() => does("set_cell", { cell })}>
              {cell === "animal" ? "Animal cell" : "Plant cell"}
            </button>
          ))}
        </div>
        <div className="preset-row">
          <button type="button" className="btn-ghost-sm" onClick={() => does("show_differences")}>
            Only in {state.cell} cells
          </button>
          <button
            type="button"
            className="btn-ghost-sm"
            onClick={() => {
              const parts = partsIn(state.cell).filter((p) => p.id !== state.target && p.id !== state.selected);
              does("ask_to_find", { part: parts[Math.floor(Math.random() * parts.length)].id });
            }}
          >
            Quiz me
          </button>
        </div>
      </div>

      <div className="cx-stage">
        <CellDiagram kind={state.cell} selected={state.selected} lit={state.lit} onPick={pick} />
      </div>

      <div className="component-controls cx-info" aria-live="polite">
        {wanted ? (
          <p>
            <strong>Find the {wanted.name.toLowerCase()}.</strong> {state.result === "wrong" && chosen ? `That is the ${chosen.name.toLowerCase()}. Try again.` : "Click it in the drawing."}
          </p>
        ) : chosen ? (
          <p>
            {state.result === "right" && <strong>Found it. </strong>}
            <strong>{chosen.name}.</strong> {chosen.job}
          </p>
        ) : state.lit.length ? (
          <p>
            <strong>Only {state.cell} cells have:</strong> {unique.map((p) => p.name.toLowerCase()).join(", ")}.
          </p>
        ) : (
          <p>Click a part of the cell to see what it does. The drawing is not to scale.</p>
        )}
        {state.note && <p className="cx-note">{state.note}</p>}
        {!wanted && (
          <div className="cx-list">
            {partsIn(state.cell).map((p) => (
              <button key={p.id} type="button" className={`chip-btn${state.selected === p.id ? " active" : ""}`} onClick={() => pick(p.id)}>
                {p.name}
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

export default CellExplorer;

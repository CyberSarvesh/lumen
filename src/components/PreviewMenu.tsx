import React, { useEffect, useRef, useState } from "react";
import { Check, Download, Eraser, Github, MessagesSquare, Shapes, Sparkles } from "lucide-react";
import { api } from "../lib/tauri";
import { REPO } from "./DemoNote";
import { MY_PACK, PACKS, type PackId } from "../lib/demoPacks";
import { loadMySky } from "../lib/mixUps";

interface PreviewMenuProps {
  pack: PackId;
  onPickPack: (id: PackId) => void;
  /** Answer a few questions and get a map of your own. */
  onFindSky: () => void;
  onDrawings: () => void;
  /** Empty the map and delete what the preview saved in this browser. */
  onStartBlank: () => void;
  /** The scripted tutor that answers in the lesson without the desktop app. */
  demoTutor: boolean;
  onDemoTutor: (on: boolean) => void;
}

/**
 * The browser preview's own controls, behind the "Demo" pill at the foot of the
 * rail: which demo dataset to run on, the scripted demo tutor, and starting over from
 * an empty map. Never shown in the desktop app.
 */
export const PreviewMenu: React.FC<PreviewMenuProps> = ({ pack, onPickPack, onFindSky, onDrawings, onStartBlank, demoTutor, onDemoTutor }) => {
  const [open, setOpen] = useState(false);
  // Starting from blank deletes saved work, so it asks first, in place.
  const [confirming, setConfirming] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);

  const close = (refocus = true) => {
    setOpen(false);
    setConfirming(false);
    if (refocus) triggerRef.current?.focus();
  };

  useEffect(() => {
    if (!open) return;
    // Land on the current choice (or, when asking, on Cancel) so the keyboard works at once.
    const panel = panelRef.current;
    (
      panel?.querySelector<HTMLElement>("[data-autofocus]") ??
      panel?.querySelector<HTMLElement>("[aria-checked='true']") ??
      panel?.querySelector<HTMLElement>("button")
    )?.focus();
    const onDown = (e: PointerEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) close(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopPropagation();
      // Escape backs out of the question first, then closes the menu.
      if (confirming) setConfirming(false);
      else close();
    };
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey, true);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey, true);
    };
  }, [open, confirming]);

  /** Up/down moves between the packs, like any radio group. */
  const onListKey = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
    e.preventDefault();
    const items = [...e.currentTarget.querySelectorAll<HTMLElement>("[role='menuitemradio']")];
    const i = items.indexOf(document.activeElement as HTMLElement);
    items[(i + (e.key === "ArrowDown" ? 1 : items.length - 1)) % items.length]?.focus();
  };

  return (
    <div className="preview-menu" ref={rootRef}>
      <button
        ref={triggerRef}
        type="button"
        className={`rail-preview ${open ? "is-open" : ""}`}
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => (open ? close() : setOpen(true))}
        title="About this demo"
      >
        Demo
      </button>

      {open && (
        <div ref={panelRef} className="preview-pop" role="dialog" aria-label="About this demo">
          {confirming ? (
            <div className="preview-confirm" role="alertdialog" aria-labelledby="pp-blank-q" aria-describedby="pp-blank-what">
              <p className="preview-confirm-q" id="pp-blank-q">
                Start from blank?
              </p>
              <div id="pp-blank-what">
                <p className="preview-pop-note">
                  This empties the map and the lesson, and deletes everything the demo has saved in this
                  browser, such as notes and edits.
                </p>
                <p className="preview-pop-note preview-confirm-warn">This can't be undone.</p>
                <p className="preview-pop-note">Your theme and the welcome tour are kept.</p>
              </div>
              <div className="preview-confirm-actions">
                <button type="button" className="btn btn-sm" data-autofocus onClick={() => setConfirming(false)}>
                  Cancel
                </button>
                <button
                  type="button"
                  className="btn btn-sm btn-erase"
                  onClick={() => {
                    onStartBlank();
                    close();
                  }}
                >
                  Erase and start blank
                </button>
              </div>
            </div>
          ) : (
            <>
              <p className="preview-pop-note">
                {pack === "blank"
                  ? "You're on a blank map. Pick a learner to load one."
                  : pack === "mine"
                    ? "This is your own sky, kept in this browser. The app keeps one for good, with a real AI tutor."
                    : "This is a demo of Lumen, with a made-up learner. What you do here stays in this browser. The app keeps a map of your own."}
              </p>

              <p className="preview-pop-label" id="pp-packs">
                Learner
              </p>
              <div role="menu" aria-labelledby="pp-packs" onKeyDown={onListKey}>
                {(loadMySky() ? [MY_PACK, ...PACKS] : PACKS).map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    role="menuitemradio"
                    aria-checked={pack === p.id}
                    className={`preview-pack ${pack === p.id ? "is-on" : ""}`}
                    onClick={() => {
                      if (pack !== p.id) onPickPack(p.id);
                      close();
                    }}
                  >
                    <span className="preview-pack-tick" aria-hidden="true">
                      {pack === p.id && <Check size={14} strokeWidth={2} />}
                    </span>
                    <span className="preview-pack-text">
                      <span className="preview-pack-name">{p.name}</span>
                      <span className="preview-pack-blurb">{p.blurb}</span>
                    </span>
                  </button>
                ))}
              </div>

              <div className="preview-pop-sep" role="separator" />
              <button
                type="button"
                className="preview-action"
                onClick={() => {
                  close(false);
                  onFindSky();
                }}
              >
                <Sparkles size={15} strokeWidth={1.6} aria-hidden="true" />
                <span>{loadMySky() ? "Find my starting sky again" : "Find my starting sky"}</span>
              </button>
              <button
                type="button"
                className="preview-action"
                onClick={() => {
                  close(false);
                  onDrawings();
                }}
              >
                <Shapes size={15} strokeWidth={1.6} aria-hidden="true" />
                <span>See what it can draw</span>
              </button>
              <button
                type="button"
                role="switch"
                aria-checked={demoTutor}
                className="preview-action preview-switch"
                onClick={() => onDemoTutor(!demoTutor)}
              >
                <MessagesSquare size={15} strokeWidth={1.6} aria-hidden="true" />
                <span className="preview-pack-text">
                  <span>Demo tutor</span>
                  <span className="preview-pack-blurb">Scripted replies and checks in the lesson. Not a model.</span>
                </span>
                <i className="preview-switch-track" aria-hidden="true" />
              </button>
              <button type="button" className="preview-action" onClick={() => setConfirming(true)}>
                <Eraser size={15} strokeWidth={1.6} aria-hidden="true" />
                <span>Start from blank…</span>
              </button>
              <div className="preview-pop-sep" role="separator" />
              <button type="button" className="preview-action" onClick={() => void api.openExternal(`${REPO}/releases/latest`)}>
                <Download size={15} strokeWidth={1.6} aria-hidden="true" />
                <span>Get Lumen for Windows</span>
              </button>
              <button type="button" className="preview-action" onClick={() => void api.openExternal(REPO)}>
                <Github size={15} strokeWidth={1.6} aria-hidden="true" />
                <span>See the code on GitHub</span>
              </button>
            </>
          )}
        </div>
      )}
    </div>
  );
};

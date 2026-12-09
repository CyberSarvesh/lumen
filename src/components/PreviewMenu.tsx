import React, { useEffect, useRef, useState } from "react";
import { Check, ChevronUp } from "lucide-react";
import { PACKS, type PackId } from "../lib/demoPacks";

interface PreviewMenuProps {
  pack: PackId;
  onPickPack: (id: PackId) => void;
}

/**
 * The browser preview's own controls, behind the "Preview" pill at the foot of the
 * rail: which demo dataset to run on. Never shown in the desktop app.
 */
export const PreviewMenu: React.FC<PreviewMenuProps> = ({ pack, onPickPack }) => {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);

  const close = (refocus = true) => {
    setOpen(false);
    if (refocus) triggerRef.current?.focus();
  };

  useEffect(() => {
    if (!open) return;
    // Land on the current choice, so arrow keys and Enter work at once.
    const panel = panelRef.current;
    (panel?.querySelector<HTMLElement>("[aria-checked='true']") ?? panel?.querySelector<HTMLElement>("button"))?.focus();
    const onDown = (e: PointerEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) close(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        close();
      }
    };
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey, true);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey, true);
    };
  }, [open]);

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
        title="Browser preview: demo data, choices for trying Lumen without the desktop app"
      >
        Preview
        <ChevronUp size={11} strokeWidth={2} aria-hidden="true" />
      </button>

      {open && (
        <div ref={panelRef} className="preview-pop" role="dialog" aria-label="Preview options">
          <p className="preview-pop-note">
            You're in the browser preview. It runs on demo data kept in this browser; the desktop app
            keeps your real map.
          </p>

          <p className="preview-pop-label" id="pp-packs">
            Dataset
          </p>
          <div role="menu" aria-labelledby="pp-packs" onKeyDown={onListKey}>
            {PACKS.map((p) => (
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
        </div>
      )}
    </div>
  );
};

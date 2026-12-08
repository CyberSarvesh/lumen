import React, { useEffect, useState } from "react";
import { getCurrentWindow } from "@tauri-apps/api/window";

/**
 * The window frame, drawn by the app so it belongs to the night sky instead of
 * the operating system. The whole strip drags the window; double-click maximises.
 * Only rendered in the desktop app.
 */
export const TitleBar: React.FC<{ title: string }> = ({ title }) => {
  const [maxed, setMaxed] = useState(false);

  useEffect(() => {
    const win = getCurrentWindow();
    let off: (() => void) | undefined;
    win.isMaximized().then(setMaxed).catch(() => {});
    win
      .onResized(() => win.isMaximized().then(setMaxed).catch(() => {}))
      .then((u) => (off = u))
      .catch(() => {});
    return () => off?.();
  }, []);

  const win = () => getCurrentWindow();

  return (
    <header className="titlebar" data-tauri-drag-region>
      <span className="titlebar-title" data-tauri-drag-region>
        {title}
      </span>
      <div className="titlebar-controls">
        <button type="button" className="tb-btn" aria-label="Minimise" onClick={() => win().minimize()}>
          <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true">
            <path d="M1 5h8" stroke="currentColor" strokeWidth="1" />
          </svg>
        </button>
        <button
          type="button"
          className="tb-btn"
          aria-label={maxed ? "Restore" : "Maximise"}
          onClick={() => win().toggleMaximize()}
        >
          {maxed ? (
            <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true">
              <path d="M2.5 2.5V1h6.5v6.5H7.5M1 2.5h6.5V9H1z" fill="none" stroke="currentColor" strokeWidth="1" />
            </svg>
          ) : (
            <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true">
              <rect x="1" y="1" width="8" height="8" fill="none" stroke="currentColor" strokeWidth="1" />
            </svg>
          )}
        </button>
        <button type="button" className="tb-btn tb-close" aria-label="Close" onClick={() => win().close()}>
          <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true">
            <path d="M1 1l8 8M9 1l-8 8" stroke="currentColor" strokeWidth="1" />
          </svg>
        </button>
      </div>
    </header>
  );
};

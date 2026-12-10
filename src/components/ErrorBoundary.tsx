// Catches an error while drawing, so one bad piece (a drawing the tutor
// wrote, a broken note) shows a small message instead of blanking the app.

import React from "react";

const KEY = "lumen.lastError";

/** Keep the last error where the next start-up (or you) can read it. */
export function rememberError(where: string, error: unknown) {
  try {
    const e = error instanceof Error ? error : new Error(String(error));
    localStorage.setItem(KEY, JSON.stringify({ at: new Date().toISOString(), where, message: e.message, stack: (e.stack ?? "").split("\n").slice(0, 8).join("\n") }));
  } catch {
    /* storage can be unavailable; the console line below still shows it */
  }
  console.error(`[Lumen] ${where}:`, error);
}

export function lastError(): { at: string; where: string; message: string; stack: string } | null {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

interface Props {
  where: string;
  fallback: (error: Error, reset: () => void) => React.ReactNode;
  /** Try again when this changes (for example the text being drawn). */
  resetKey?: unknown;
  children: React.ReactNode;
}
interface State {
  error: Error | null;
}

export class ErrorBoundary extends React.Component<Props, State> {
  state: State = { error: null };
  static getDerivedStateFromError(error: Error): State {
    return { error };
  }
  componentDidCatch(error: Error) {
    rememberError(this.props.where, error);
  }
  componentDidUpdate(prev: Props) {
    if (this.state.error && prev.resetKey !== this.props.resetKey) this.setState({ error: null });
  }
  render() {
    return this.state.error ? this.props.fallback(this.state.error, () => this.setState({ error: null })) : this.props.children;
  }
}

/** Last resort for the whole window: say what happened and offer a way back. */
export const AppFallback: React.FC<{ error: Error; reset: () => void }> = ({ error, reset }) => (
  <div role="alert" style={{ minHeight: "100vh", display: "grid", placeItems: "center", background: "var(--bg, #0b0b0c)", color: "var(--text, #f1ebe1)", padding: 24 }}>
    <div style={{ maxWidth: 560 }}>
      <h2 style={{ margin: "0 0 8px" }}>Something went wrong drawing this screen</h2>
      <p style={{ margin: "0 0 12px", color: "var(--text-soft, #b9b5ad)" }}>Your notes and progress are safe. This was the error:</p>
      <pre style={{ whiteSpace: "pre-wrap", background: "var(--surface, #121213)", border: "1px solid var(--line, #333)", borderRadius: 10, padding: 12, fontSize: 12, maxHeight: 220, overflow: "auto" }}>{error.message}</pre>
      <div style={{ display: "flex", gap: 8, marginTop: 12 }}>
        <button type="button" className="btn btn-primary" onClick={reset}>
          Try again
        </button>
        <button type="button" className="btn" onClick={() => location.reload()}>
          Reload the app
        </button>
      </div>
    </div>
  </div>
);

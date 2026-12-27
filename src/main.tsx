import React from "react";
import ReactDOM from "react-dom/client";
import "./styles/app.css";
import App from "./App";
import { keepFocusInDialogs } from "./lib/dialogs";
import { startTextSize } from "./lib/textSize";
import { AppFallback, ErrorBoundary, rememberError } from "./components/ErrorBoundary";

window.addEventListener("error", (e) => rememberError("window error", e.error ?? e.message));
window.addEventListener("unhandledrejection", (e) => rememberError("unhandled promise", e.reason));

keepFocusInDialogs();
startTextSize();

// Disable default browser context menu for clean native desktop feel
window.addEventListener("contextmenu", (e) => {
  const target = e.target as HTMLElement | null;
  if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA")) return;
  e.preventDefault();
});

ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
  <React.StrictMode>
    <ErrorBoundary where="the app" fallback={(error, reset) => <AppFallback error={error} reset={reset} />}>
      <App />
    </ErrorBoundary>
  </React.StrictMode>
);

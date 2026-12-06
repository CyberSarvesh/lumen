import React from "react";
import ReactDOM from "react-dom/client";
import "./styles/app.css";
import App from "./App";

// Disable default browser context menu for clean native desktop feel
window.addEventListener("contextmenu", (e) => {
  const target = e.target as HTMLElement | null;
  if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA")) return;
  e.preventDefault();
});

ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);

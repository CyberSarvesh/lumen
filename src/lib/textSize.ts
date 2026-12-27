// How large everything in the window is, for eyes and screens that need it.
import { getCurrentWebview } from "@tauri-apps/api/webview";
import { isTauriRuntime } from "./tauri";

export const SIZES = [
  { zoom: 0.9, label: "Small" },
  { zoom: 1, label: "Normal" },
  { zoom: 1.15, label: "Large" },
  { zoom: 1.3, label: "Larger" },
];
const KEY = "lumen.textSize";

/** The saved size, or Normal for anything that isn't one of ours. */
export const readSize = (saved: string | null) => SIZES.find((s) => String(s.zoom) === saved)?.zoom ?? 1;
/** One step larger or smaller, stopping at the ends. */
export const stepSize = (zoom: number, by: 1 | -1) => SIZES[Math.min(SIZES.length - 1, Math.max(0, SIZES.findIndex((s) => s.zoom === zoom) + by))].zoom;

export const textSize = () => readSize(localStorage.getItem(KEY));
const CHANGED = "lumen:text-size";

export function setTextSize(zoom: number) {
  localStorage.setItem(KEY, String(zoom));
  void getCurrentWebview().setZoom(zoom).catch((e) => console.error("Could not change the text size:", e));
  window.dispatchEvent(new Event(CHANGED));
}

export function onTextSize(f: () => void) {
  window.addEventListener(CHANGED, f);
  return () => window.removeEventListener(CHANGED, f);
}

/** The size from last time, and Ctrl with plus, minus and 0. */
export function startTextSize() {
  if (!isTauriRuntime()) return; // A browser has its own zoom.
  if (textSize() !== 1) setTextSize(textSize());
  window.addEventListener("keydown", (e) => {
    if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
    const to = e.key === "+" || e.key === "=" ? stepSize(textSize(), 1) : e.key === "-" ? stepSize(textSize(), -1) : e.key === "0" ? 1 : null;
    if (to === null) return;
    e.preventDefault();
    setTextSize(to);
  });
}

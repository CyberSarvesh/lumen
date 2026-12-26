// The plugins the learner has added: on disk in the desktop app, in the
// browser's storage in the preview (so a plugin can be tried with `npm run dev`).
import { api, isTauriRuntime } from "../tauri";

export interface Shelf {
  supported: boolean;
  on: boolean;
  held_back: boolean;
  plugins: { id: string; text: string; paused: boolean }[];
}

const KEY = "lumen.plugins";
type Kept = Pick<Shelf, "on" | "plugins"> & { saves: Record<string, string> };

const kept = (): Kept => {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? "");
    if (Array.isArray(v?.plugins)) return v;
  } catch {
    // Nothing kept yet.
  }
  return { on: true, plugins: [], saves: {} };
};
const change = async (f: (k: Kept) => void) => {
  const k = kept();
  f(k);
  localStorage.setItem(KEY, JSON.stringify(k));
};

const inBrowser: typeof api.plugins = {
  list: async () => ({ supported: true, held_back: false, ...kept() }),
  add: (id, text) =>
    change((k) => {
      k.plugins = [...k.plugins.filter((p) => p.id !== id), { id, text, paused: false }].sort((a, b) => a.id.localeCompare(b.id));
    }),
  remove: (id) =>
    change((k) => {
      k.plugins = k.plugins.filter((p) => p.id !== id);
      delete k.saves[id];
    }),
  pause: (id, paused) => change((k) => k.plugins.forEach((p) => p.id === id && (p.paused = paused))),
  setOn: (on) => change((k) => void (k.on = on)),
  save: (id, value) => change((k) => void (k.saves[id] = value)),
  load: async (id) => kept().saves[id] ?? null,
};

export const shelf = isTauriRuntime() ? api.plugins : inBrowser;

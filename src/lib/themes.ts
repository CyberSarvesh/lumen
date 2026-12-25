// Themes made of three colours, by the 60-30-10 rule: a base for most of the
// screen, a panel colour for the layers on it, and an accent for the things you
// press. Everything else is worked out from those three. A theme is light or
// dark underneath (its mode), which keeps the mastery lights and the
// misconception violet as tokens.css draws them for that mode.

export type Mode = "night" | "day";

export interface Trio {
  base: string; // 60%
  panel: string; // 30%
  accent: string; // 10%
}

export interface Theme3 extends Trio {
  id: string;
  name: string;
  mode: Mode;
  /** The palette's own foreground, where it has one. */
  text?: string;
  /** tokens.css already says exactly this, so nothing is generated. */
  builtin?: boolean;
}

/*
 * Published palettes: Rosé Pine (rosepinetheme.com), Nord (nordtheme.com),
 * Dracula (draculatheme.com) and Solarized (ethanschoonover.com/solarized).
 * Observatory, Forest, Daylight, Sage and Blush are ours.
 */
export const THEMES: Theme3[] = [
  { id: "rosepine", name: "Rosé Pine", mode: "night", base: "#191724", panel: "#26233a", accent: "#ebbcba", text: "#e0def4" },
  { id: "observatory", name: "Observatory", mode: "night", base: "#0b0b0c", panel: "#1b1b1d", accent: "#ffbf7a", text: "#f1ebe1", builtin: true },
  { id: "forest", name: "Forest", mode: "night", base: "#16241c", panel: "#22362a", accent: "#d9c98a", text: "#e6ecdc" },
  { id: "nord", name: "Nord", mode: "night", base: "#2e3440", panel: "#3b4252", accent: "#88c0d0", text: "#eceff4" },
  { id: "dracula", name: "Dracula", mode: "night", base: "#282a36", panel: "#3a3d4f", accent: "#50fa7b", text: "#f8f8f2" },
  { id: "deepsea", name: "Deep Sea", mode: "night", base: "#002b36", panel: "#073642", accent: "#2aa198", text: "#eee8d5" },
  { id: "daylight", name: "Daylight", mode: "day", base: "#eef0f6", panel: "#ffffff", accent: "#bf5a12", text: "#141b34", builtin: true },
  { id: "solarized", name: "Solarized", mode: "day", base: "#fdf6e3", panel: "#eee8d5", accent: "#268bd2", text: "#073642" },
  { id: "sage", name: "Sage", mode: "day", base: "#edf3e8", panel: "#dbe7d2", accent: "#3d6b2f", text: "#1f2d1a" },
  { id: "blush", name: "Blush", mode: "day", base: "#fdf2f4", panel: "#f7e0e6", accent: "#b0305c", text: "#3d1f2c" },
];

export const CUSTOM_ID = "custom";
export const DEFAULT_CUSTOM: Trio = { base: "#1a1b26", panel: "#24283b", accent: "#ff9e64" };

type RGB = [number, number, number];
const parse = (hex: string): RGB => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as RGB;
const hex = (c: number[]) => `#${c.map((v) => Math.round(v).toString(16).padStart(2, "0")).join("")}`;
export const mix = (a: string, b: string, t: number) => hex(parse(a).map((v, i) => v + (parse(b)[i] - v) * t));
const alpha = (c: string, a: number) => `rgba(${parse(c).join(", ")}, ${a})`;

function luminance(c: string) {
  const [r, g, b] = parse(c).map((v) => {
    const x = v / 255;
    return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrast(a: string, b: string) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

/** Step `colour` toward `target` until `ok`, giving up at the target itself. */
function until(colour: string, target: string, ok: (c: string) => boolean) {
  for (let t = 0; t < 1; t += 0.05) {
    const c = mix(colour, target, t);
    if (ok(c)) return c;
  }
  return target;
}

/** A light background makes a light theme. */
export const modeOf = (theme: Trio & { mode?: Mode }): Mode => theme.mode ?? (luminance(theme.base) > 0.35 ? "day" : "night");

/** Keep any three colours usable: a base clearly dark or light, a panel close to it, an accent that shows. */
export function tame(theme: Trio & { mode?: Mode }): Trio {
  const day = modeOf(theme) === "day";
  const far = day ? "#ffffff" : "#000000";
  const base = until(theme.base, far, (c) => (day ? luminance(c) >= 0.75 : luminance(c) <= 0.045));
  const near = until(theme.panel, far, (c) => (day ? luminance(c) >= 0.65 : luminance(c) <= 0.08));
  const panel = until(near, base, (c) => contrast(c, base) <= 1.6);
  // Link text is drawn in the accent, so it has to read on the base.
  const accent = until(theme.accent, day ? "#000000" : "#ffffff", (c) => contrast(c, base) >= 4.5 && contrast(c, panel) >= 3);
  return { base, panel, accent };
}

/** Every colour token the three make. Plain hex where the map canvas reads it. */
export function tokens(theme: Trio & { text?: string; mode?: Mode }): Record<string, string> {
  const day = modeOf(theme) === "day";
  const { base, panel, accent } = tame(theme);
  const text = theme.text ?? mix(day ? "#000000" : "#ffffff", base, 0.12);
  const surface = mix(base, panel, 0.7);
  const faint = until(mix(text, base, 0.42), text, (c) => contrast(c, panel) >= 4.5 && contrast(c, base) >= 4.5);
  const darkInk = mix(day ? "#000000" : base, "#000000", 0.6);
  const ink = contrast(darkInk, accent) > contrast("#ffffff", accent) ? darkInk : "#ffffff";
  const glass = day ? mix(base, "#ffffff", 0.6) : surface;
  return {
    "--bg": base,
    "--bg-deep": mix(base, "#000000", day ? 0.04 : 0.25),
    "--surface": surface,
    "--surface-raised": panel,
    "--glass": alpha(glass, day ? 0.74 : 0.68),
    "--glass-strong": alpha(day ? glass : base, 0.93),
    "--line": alpha(text, 0.1),
    "--line-strong": alpha(text, 0.19),
    "--text": text,
    "--text-soft": until(mix(text, base, 0.2), text, (c) => contrast(c, panel) >= 4.5),
    "--text-faint": faint,
    "--accent": accent,
    "--accent-ink": ink,
    "--accent-soft": alpha(accent, day ? 0.1 : 0.13),
    "--accent-glow": alpha(accent, day ? 0.2 : 0.32),
    "--focus": accent,
    "--canvas-bg": mix(base, panel, 0.25),
    "--canvas-grid": alpha(text, 0.07),
    "--canvas-axis": alpha(text, 0.36),
  };
}

export interface Choice {
  id: string;
  custom: Trio;
}

const KEY = "lumen.theme";
export const CUSTOM_KEY = "lumen.customColours";
/** What index.html puts on the page before the app has loaded. */
export const LAUNCH_KEY = "lumen.launch";
const HEX = /^#[0-9a-f]{6}$/i;

const known = (id: string | null): id is string => id === CUSTOM_ID || THEMES.some((t) => t.id === id);

/**
 * The theme id to start in. `saved` once held "night" or "day", with the night's
 * colours under their own key; with nothing saved, follow the computer.
 */
export function startingId(saved: string | null, oldNight: string | null, computerIsLight: boolean): string {
  if (saved === "day") return "daylight";
  if (saved === "night") return known(oldNight) ? oldNight : "rosepine";
  if (known(saved)) return saved;
  return computerIsLight ? "daylight" : "rosepine";
}

export function savedChoice(): Choice {
  let custom = DEFAULT_CUSTOM;
  try {
    const c = JSON.parse(localStorage.getItem(CUSTOM_KEY) ?? "null");
    if (c && [c.base, c.panel, c.accent].every((v) => typeof v === "string" && HEX.test(v))) custom = c;
  } catch {
    // A damaged entry falls back to the default colours.
  }
  const light = window.matchMedia("(prefers-color-scheme: light)").matches;
  const id = startingId(localStorage.getItem(KEY), localStorage.getItem("lumen.nightColours"), light);
  return { id, custom };
}

export const themeOf = ({ id, custom }: Choice): Trio & { mode?: Mode; text?: string; builtin?: boolean } =>
  id === CUSTOM_ID ? custom : (THEMES.find((t) => t.id === id) ?? THEMES[0]);

/**
 * Put a theme on the page: its mode on <html>, and its tokens in a style sheet
 * of their own, so changing mode never leaves another theme's colours behind.
 */
export function applyTheme(choice: Choice): Mode {
  const theme = themeOf(choice);
  const mode = modeOf(theme);
  let sheet = document.getElementById("lumen-theme");
  if (!sheet) {
    sheet = document.createElement("style");
    sheet.id = "lumen-theme";
    document.head.appendChild(sheet);
  }
  const rules = theme.builtin
    ? ""
    : Object.entries(tokens(theme))
        .map(([name, value]) => `${name}:${value};`)
        .join("");
  const css = `html[data-theme="${mode}"]{${rules}}`;
  sheet.textContent = css;
  const root = document.documentElement;
  root.setAttribute("data-theme", mode);
  // Canvases watch this attribute too, to redraw between two themes of one mode.
  const palette = choice.id === CUSTOM_ID ? `custom-${Object.values(choice.custom).join("")}` : choice.id;
  root.setAttribute("data-palette", palette);
  localStorage.setItem(LAUNCH_KEY, JSON.stringify({ mode, palette, css }));
  localStorage.setItem(KEY, choice.id);
  localStorage.setItem(CUSTOM_KEY, JSON.stringify(choice.custom));
  return mode;
}

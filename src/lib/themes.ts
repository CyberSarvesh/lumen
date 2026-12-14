// Night themes made of three colours, by the 60-30-10 rule: a base for most of
// the screen, a panel colour for the layers on it, and an accent for the things
// you press. Everything else is worked out from those three. The mastery lights
// and the misconception violet carry meaning, so no theme changes the lights.

export interface Trio {
  base: string; // 60%
  panel: string; // 30%
  accent: string; // 10%
}

export interface Theme3 extends Trio {
  id: string;
  name: string;
  /** The palette's own foreground, where it has one. */
  text?: string;
}

/*
 * Colour values from each project's published palette:
 * Rosé Pine (rosepinetheme.com), Kanagawa (github.com/rebelot/kanagawa.nvim),
 * Everforest (github.com/sainnhe/everforest), Nord (nordtheme.com).
 */
export const THEMES: Theme3[] = [
  { id: "rosepine", name: "Rosé Pine", base: "#191724", panel: "#26233a", accent: "#f6c177", text: "#e0def4" },
  { id: "observatory", name: "Observatory", base: "#0b0b0c", panel: "#1b1b1d", accent: "#ffbf7a", text: "#f1ebe1" },
  { id: "kanagawa", name: "Kanagawa", base: "#1f1f28", panel: "#2a2a37", accent: "#e6c384", text: "#dcd7ba" },
  { id: "everforest", name: "Everforest", base: "#2d353b", panel: "#3d484d", accent: "#a7c080", text: "#d3c6aa" },
  { id: "nord", name: "Nord", base: "#2e3440", panel: "#3b4252", accent: "#88c0d0", text: "#eceff4" },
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

/** Keep any three colours usable at night: a dark base, a panel close to it, an accent that shows. */
export function tame({ base, panel, accent }: Trio): Trio {
  const b = until(base, "#000000", (c) => luminance(c) <= 0.045);
  const darkPanel = until(panel, "#000000", (c) => luminance(c) <= 0.08);
  const p = until(darkPanel, b, (c) => contrast(c, b) <= 1.6);
  return { base: b, panel: p, accent: until(accent, "#ffffff", (c) => contrast(c, p) >= 3) };
}

/** Every colour token the three make. Plain hex where the map canvas reads it. */
export function tokens(theme: Trio & { text?: string }): Record<string, string> {
  const { base, panel, accent } = tame(theme);
  const text = theme.text ?? mix("#ffffff", base, 0.12);
  const surface = mix(base, panel, 0.45);
  const faint = until(mix(text, base, 0.42), text, (c) => contrast(c, panel) >= 4.5);
  const darkInk = mix(base, "#000000", 0.6);
  const ink = contrast(darkInk, accent) > contrast("#ffffff", accent) ? darkInk : "#ffffff";
  return {
    "--bg": base,
    "--bg-deep": mix(base, "#000000", 0.25),
    "--surface": surface,
    "--surface-raised": panel,
    "--glass": alpha(surface, 0.68),
    "--glass-strong": alpha(base, 0.93),
    "--line": alpha(text, 0.09),
    "--line-strong": alpha(text, 0.17),
    "--text": text,
    "--text-soft": mix(text, base, 0.2),
    "--text-faint": faint,
    "--accent": accent,
    "--accent-ink": ink,
    "--accent-soft": alpha(accent, 0.13),
    "--accent-glow": alpha(accent, 0.32),
    "--focus": accent,
    "--shadow": "#c4a7e7",
    "--shadow-soft": "rgba(196, 167, 231, 0.14)",
    "--shadow-text": "#d9c6f2",
    "--canvas-bg": mix(base, panel, 0.25),
    "--canvas-grid": alpha(text, 0.06),
    "--canvas-axis": alpha(text, 0.32),
  };
}

export interface Choice {
  id: string;
  custom: Trio;
}

const KEY = "lumen.nightColours";
const CUSTOM_KEY = "lumen.customColours";
const HEX = /^#[0-9a-f]{6}$/i;

export function savedChoice(): Choice {
  const id = localStorage.getItem(KEY);
  let custom = DEFAULT_CUSTOM;
  try {
    const c = JSON.parse(localStorage.getItem(CUSTOM_KEY) ?? "null");
    if (c && [c.base, c.panel, c.accent].every((v) => typeof v === "string" && HEX.test(v))) custom = c;
  } catch {
    // A damaged entry falls back to the default colours.
  }
  return { id: id === CUSTOM_ID || THEMES.some((t) => t.id === id) ? id! : THEMES[0].id, custom };
}

export const trioOf = ({ id, custom }: Choice) =>
  id === CUSTOM_ID ? custom : (THEMES.find((t) => t.id === id) ?? THEMES[0]);

/**
 * Write the night tokens into a style sheet (not onto <html>, which would
 * override daylight too). Observatory is what tokens.css already says.
 */
export function applyChoice(choice: Choice) {
  const trio = trioOf(choice);
  let sheet = document.getElementById("lumen-theme");
  if (!sheet) {
    sheet = document.createElement("style");
    sheet.id = "lumen-theme";
    document.head.appendChild(sheet);
  }
  const rules =
    choice.id === "observatory"
      ? ""
      : Object.entries(tokens(trio))
          .map(([name, value]) => `${name}:${value};`)
          .join("");
  sheet.textContent = `html[data-theme="night"]{${rules}}`;
  const root = document.documentElement;
  root.style.setProperty("--night-bg", tame(trio).base);
  // Canvases watch this attribute to know when to redraw.
  root.setAttribute("data-palette", choice.id === CUSTOM_ID ? `custom-${Object.values(choice.custom).join("")}` : choice.id);
  localStorage.setItem(KEY, choice.id);
  localStorage.setItem(CUSTOM_KEY, JSON.stringify(choice.custom));
}

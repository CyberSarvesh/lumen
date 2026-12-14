// Which colours the night theme wears. The lights on the map stay the same:
// they say how well an idea is understood.

export type NightColours = "rosepine" | "observatory";

const KEY = "lumen.nightColours";

export function savedNightColours(): NightColours {
  return localStorage.getItem(KEY) === "observatory" ? "observatory" : "rosepine";
}

/** Set on <html>, beside data-theme; tokens.css does the rest. */
export function applyNightColours(colours: NightColours) {
  document.documentElement.setAttribute("data-palette", colours);
  localStorage.setItem(KEY, colours);
}

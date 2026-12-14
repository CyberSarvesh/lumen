import { useEffect, useState } from "react";

/**
 * Canvas instruments read colours from CSS variables when they draw. They don't
 * redraw on their own when the theme changes, so this returns a number that
 * changes whenever <html data-theme> or its night colours do; put it in the draw effect's deps.
 */
export function useThemeVersion(): number {
  const [version, setVersion] = useState(0);
  useEffect(() => {
    const obs = new MutationObserver(() => setVersion((v) => v + 1));
    obs.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme", "data-palette"] });
    return () => obs.disconnect();
  }, []);
  return version;
}

// Tab stays inside an open dialog: what is behind it is covered, so reaching it
// with the keyboard would only lose your place.

const FOCUSABLE = 'a[href], button:not(:disabled), input:not(:disabled):not([type="hidden"]), select:not(:disabled), textarea:not(:disabled), iframe, [tabindex]:not([tabindex="-1"])';

/** Where Tab should land, or null to let the browser move it. */
export function nextFocus<T>(items: T[], now: T | null, back: boolean): T | null {
  if (items.length === 0) return null;
  const at = now === null ? -1 : items.indexOf(now);
  if (at === -1) return back ? items[items.length - 1] : items[0];
  if (back && at === 0) return items[items.length - 1];
  if (!back && at === items.length - 1) return items[0];
  return null;
}

/** Listen for Tab for as long as the app runs. Returns how to stop. */
export function keepFocusInDialogs(): () => void {
  const onKey = (e: KeyboardEvent) => {
    if (e.key !== "Tab" || e.ctrlKey || e.altKey || e.metaKey) return;
    const dialog = [...document.querySelectorAll<HTMLElement>('[role="dialog"][aria-modal="true"]')].at(-1);
    if (!dialog) return;
    const items = [...dialog.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((el) => el.offsetParent !== null || el.getClientRects().length > 0);
    const to = nextFocus(items, document.activeElement as HTMLElement | null, e.shiftKey);
    if (!to) return;
    e.preventDefault();
    to.focus();
  };
  window.addEventListener("keydown", onKey);
  return () => window.removeEventListener("keydown", onKey);
}

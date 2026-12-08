// How well your sureness matches your results, over time. Every graded check
// you answer with a confidence is kept locally; the lesson strip turns them
// into one honest sentence ("when you say Sure, you're right 4 times in 5").

export interface CalibrationEntry {
  confidence: number; // 0..1
  correct: boolean;
  concept: string;
  at: number;
}

const KEY = "lumen.calibration";
const MAX = 200;
const EVENT = "lumen:calibration";

export function readCalibration(): CalibrationEntry[] {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? "[]");
    return Array.isArray(raw) ? raw : [];
  } catch {
    return [];
  }
}

export function recordCalibration(e: Omit<CalibrationEntry, "at">) {
  const all = [...readCalibration(), { ...e, at: Date.now() }].slice(-MAX);
  try {
    localStorage.setItem(KEY, JSON.stringify(all));
  } catch {
    /* storage full or blocked: calibration is a nicety */
  }
  window.dispatchEvent(new Event(EVENT));
}

export function onCalibrationChange(fn: () => void) {
  window.addEventListener(EVENT, fn);
  return () => window.removeEventListener(EVENT, fn);
}

export interface CalibrationSummary {
  n: number;
  /** Mean stated confidence. */
  sure: number;
  /** Share actually right. */
  right: number;
  /** sure - right: positive is overconfident. */
  gap: number;
  /** Four buckets (0-.25, .25-.5, .5-.75, .75-1): stated vs actual. */
  buckets: { sure: number; right: number; n: number }[];
  recent: CalibrationEntry[];
}

export function summarise(entries: CalibrationEntry[]): CalibrationSummary | null {
  if (entries.length === 0) return null;
  const n = entries.length;
  const sure = entries.reduce((s, e) => s + e.confidence, 0) / n;
  const right = entries.filter((e) => e.correct).length / n;
  const buckets = [0, 1, 2, 3].map((b) => {
    const xs = entries.filter((e) => Math.min(3, Math.floor(e.confidence * 4)) === b);
    return {
      n: xs.length,
      sure: xs.length ? xs.reduce((s, e) => s + e.confidence, 0) / xs.length : (b + 0.5) / 4,
      right: xs.length ? xs.filter((e) => e.correct).length / xs.length : 0,
    };
  });
  return { n, sure, right, gap: sure - right, buckets, recent: entries.slice(-12) };
}

export function calibrationLine(s: CalibrationSummary): string {
  if (s.n < 3) return `${s.n} check${s.n === 1 ? "" : "s"} so far. Your sense of sureness is still being measured.`;
  const g = s.gap;
  if (Math.abs(g) < 0.1) return "Your sureness matches your results. Trust it.";
  if (g > 0) return `You feel ${Math.round(g * 100)} points surer than your results. Slow down on the ones that feel obvious.`;
  return `You're right more often than you think, by ${Math.round(-g * 100)} points.`;
}

// The moment a mix-up is cleared: its shadow holds for a breath, then drains
// away from the idea outwards, step by step, and each idea it covered flares.
import { walk, type Analysis } from "./graphMath";
import type { MisconceptionNode } from "../types/lumen";

export interface Lift {
  rootId: string;
  /** Every idea the shadow fell on, with its distance in steps. */
  reach: Map<string, number>;
  /** Changes each time, so the same shadow can lift again. */
  n: number;
}

const HOLD_MS = 1000;
const STEP_MS = 380;
const DRAIN_MS = 750;

export const liftOf = (a: Analysis, rootId: string, n = Date.now()): Lift => ({ rootId, reach: walk(a, rootId, "down"), n });

/** When the idea `hop` steps away is clear again, in ms from the start. */
export const clearAt = (hop: number) => HOLD_MS + hop * STEP_MS + DRAIN_MS;

/** How much of the shadow is left on an idea `hop` steps away: 1 all of it, 0 none. */
export function shadowLeft(hop: number, ms: number): number {
  const t = (ms - HOLD_MS - hop * STEP_MS) / DRAIN_MS;
  return 1 - Math.min(1, Math.max(0, t));
}

export const liftLength = (lift: Lift) => clearAt(Math.max(0, ...lift.reach.values()));

/** Whether clearing `id` takes the last shadow off its idea. */
export const lastShadow = (all: MisconceptionNode[], id: string, conceptId: string): boolean =>
  !all.some((m) => !m.resolved && m.concept_id === conceptId && m.id !== id);

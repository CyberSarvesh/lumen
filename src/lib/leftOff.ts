// The lesson that was open when Lumen was last closed, offered on the map.
import type { TutorTurn } from "../types/lumen";

export interface LeftOff {
  title: string;
  /** It ended on a question that was never answered. */
  waiting: boolean;
}

/** Null when there is nothing in the lesson to go back to. */
export function leftOff(turns: TutorTurn[], title: string): LeftOff | null {
  if (!turns.some((t) => t.text.trim() || t.checkCard)) return null;
  const lastCard = turns.filter((t) => t.checkCard).at(-1)?.checkCard;
  return { title, waiting: !!lastCard && !lastCard.answered };
}

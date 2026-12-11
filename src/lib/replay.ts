import type { PendingComponentAction } from "@components/types";
import type { TutorTurn } from "../types/lumen";

/** What the tutor did to the instruments of a lesson, to put them back as they were. */
export function replayActions(turns: TutorTurn[], anchors: Record<string, string>): PendingComponentAction[] {
  return turns
    .flatMap((t) => t.tools)
    .flatMap((tool, i) => {
      const [componentId, action] = tool.name.split("__");
      if (!action || !anchors[componentId] || tool.isError) return [];
      return [{ id: `replay-${i}`, componentId, action, args: tool.input as Record<string, unknown>, timestamp: i, replay: true }];
    });
}

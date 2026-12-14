import { describe, expect, it } from "vitest";
import { groupByDay } from "../lessonDays";

// Local times, so the test reads the same in any time zone.
const at = (month: number, date: number, hour = 12) => ({ started_at: new Date(2026, month, date, hour).toISOString() });

describe("groupByDay", () => {
  const now = new Date(2026, 11, 14, 0, 30);

  it("goes by the calendar day, not by hours passed", () => {
    const groups = groupByDay([at(11, 14, 0), at(11, 13, 23), at(11, 9), at(11, 7)], now);
    expect(groups.map((g) => [g.label, g.lessons.length])).toEqual([
      ["Today", 1],
      ["Yesterday", 1],
      ["This week", 1],
      ["Earlier", 1],
    ]);
  });

  it("leaves out empty groups and keeps an unreadable date", () => {
    expect(groupByDay([], now)).toEqual([]);
    expect(groupByDay([{ started_at: "" }], now).map((g) => g.label)).toEqual(["Earlier"]);
  });
});

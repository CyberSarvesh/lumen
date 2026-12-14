// The lesson list, broken up by when each lesson was begun.

export interface DayGroup<T> {
  label: "Today" | "Yesterday" | "This week" | "Earlier";
  lessons: T[];
}

const day = (d: Date) => Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86_400_000);

/** Groups lessons by local calendar day, keeping the order they arrive in. */
export function groupByDay<T extends { started_at: string }>(lessons: T[], now = new Date()): DayGroup<T>[] {
  const groups: DayGroup<T>[] = [];
  for (const lesson of lessons) {
    const ago = day(now) - day(new Date(lesson.started_at));
    // A date that cannot be read compares false everywhere and lands in Earlier.
    const label = ago <= 0 ? "Today" : ago === 1 ? "Yesterday" : ago < 7 ? "This week" : "Earlier";
    const group = groups.find((g) => g.label === label);
    if (group) group.lessons.push(lesson);
    else groups.push({ label, lessons: [lesson] });
  }
  return groups;
}

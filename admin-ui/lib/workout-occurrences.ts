import type { ClassSchedule } from "@/lib/class-schedules";

/**
 * Ordering and searching the class occurrences a workout can be linked to.
 *
 * Kept free of React so the rules can be tested on their own.
 */

/** The fields the picker shows or searches; the full schedule is far larger. */
export type ClassOccurrence = Pick<
  ClassSchedule,
  "id" | "className" | "classDate" | "startTime" | "endTime"
> &
  Partial<
    Pick<
      ClassSchedule,
      "coachName" | "branchName" | "isCancelled" | "isCompleted" | "workoutId"
    >
  >;

/** The current Jakarta wall clock: `yyyy-MM-dd` and `HH:mm`. */
export type WallClock = { date: string; time: string };

const MONTHS = [
  "january",
  "february",
  "march",
  "april",
  "may",
  "june",
  "july",
  "august",
  "september",
  "october",
  "november",
  "december",
];

const WEEKDAYS = [
  "sunday",
  "monday",
  "tuesday",
  "wednesday",
  "thursday",
  "friday",
  "saturday",
];

/** Drops everything the picker does not use before it goes to the browser. */
export function toOccurrence(schedule: ClassSchedule): ClassOccurrence {
  return {
    id: schedule.id,
    className: schedule.className,
    classDate: schedule.classDate,
    startTime: schedule.startTime,
    endTime: schedule.endTime,
    coachName: schedule.coachName,
    branchName: schedule.branchName,
    isCancelled: schedule.isCancelled,
    isCompleted: schedule.isCompleted,
    workoutId: schedule.workoutId,
  };
}

/** Whether the class has not finished yet, on the Jakarta clock. */
export function isUpcoming(occurrence: ClassOccurrence, now: WallClock) {
  if (occurrence.isCompleted) return false;
  const date = occurrence.classDate.slice(0, 10);
  if (date !== now.date) return date > now.date;
  return (occurrence.endTime || occurrence.startTime).slice(0, 5) > now.time;
}

/**
 * Upcoming classes first, soonest at the top, then past ones, latest first.
 *
 * Either way the class nearest to now leads its group, which is the one a
 * workout is usually written for.
 */
export function splitOccurrences(
  occurrences: ClassOccurrence[],
  now: WallClock
): { upcoming: ClassOccurrence[]; past: ClassOccurrence[] } {
  const upcoming: ClassOccurrence[] = [];
  const past: ClassOccurrence[] = [];
  for (const occurrence of occurrences) {
    (isUpcoming(occurrence, now) ? upcoming : past).push(occurrence);
  }
  upcoming.sort(byStart);
  past.sort((a, b) => byStart(b, a));
  return { upcoming, past };
}

function byStart(a: ClassOccurrence, b: ClassOccurrence) {
  return (
    a.classDate.slice(0, 10).localeCompare(b.classDate.slice(0, 10)) ||
    a.startTime.localeCompare(b.startTime) ||
    a.className.localeCompare(b.className) ||
    a.id.localeCompare(b.id)
  );
}

/**
 * Occurrences matching every word of the query, in their existing order.
 *
 * Words may mix fields: "crossfit kedoya 4 dec" is a class, a branch and a day.
 */
export function searchOccurrences(
  occurrences: ClassOccurrence[],
  query: string
): ClassOccurrence[] {
  const terms = query
    .toLowerCase()
    .split(/[\s,•]+/)
    .filter(Boolean);
  if (!terms.length) return occurrences;
  return occurrences.filter((occurrence) =>
    terms.every((term) => matchesTerm(occurrence, term))
  );
}

function matchesTerm(occurrence: ClassOccurrence, term: string): boolean {
  const text = [
    occurrence.className,
    occurrence.coachName,
    occurrence.branchName,
  ]
    .join(" ")
    .toLowerCase();
  const [year, month, day] = occurrence.classDate
    .slice(0, 10)
    .split("-")
    .map(Number);

  // A bare "4" is a day of the month, or a whole number in a name. Matching it
  // anywhere would make "4 dec" also find the 14th and the 24th.
  if (/^\d{1,2}$/.test(term)) {
    return (
      Number(term) === day ||
      text.split(/[^\p{L}\p{N}]+/u).includes(term)
    );
  }

  // 7:00, 07:00 or 07:
  if (/^\d{1,2}:\d{0,2}$/.test(term)) {
    return occurrence.startTime.startsWith(
      term.indexOf(":") === 1 ? `0${term}` : term
    );
  }

  // 2026-12-04 or 2026-12
  const iso = /^(\d{4})[-/](\d{1,2})(?:[-/](\d{1,2}))?$/.exec(term);
  if (iso) {
    return (
      Number(iso[1]) === year &&
      Number(iso[2]) === month &&
      (!iso[3] || Number(iso[3]) === day)
    );
  }

  // 04/12/2026 or 4/12, day first as dates are written in Indonesia.
  const dayFirst = /^(\d{1,2})[-/](\d{1,2})(?:[-/](\d{4}))?$/.exec(term);
  if (dayFirst) {
    return (
      Number(dayFirst[1]) === day &&
      Number(dayFirst[2]) === month &&
      (!dayFirst[3] || Number(dayFirst[3]) === year)
    );
  }

  if (text.includes(term)) return true;
  if (term === String(year)) return true;
  if (term.length < 3) return false;

  const weekday = new Date(Date.UTC(year, month - 1, day)).getUTCDay();
  return (
    MONTHS[month - 1]?.startsWith(term) || WEEKDAYS[weekday].startsWith(term)
  );
}

/** `Fri`, for the date line of an option. */
export function weekdayShort(classDate: string): string {
  const date = new Date(`${classDate.slice(0, 10)}T00:00:00Z`);
  const name = WEEKDAYS[date.getUTCDay()];
  return name ? name[0].toUpperCase() + name.slice(1, 3) : "";
}

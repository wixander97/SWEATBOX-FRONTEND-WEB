/**
 * Pure rules behind the Class Schedule screens: calendar periods, list
 * sorting and filtering, and what an edit applies to.
 *
 * Free of React and the API client so it can be unit-tested directly. A class
 * date is a calendar date, so everything here works on `YYYY-MM-DD` strings and
 * does its arithmetic in UTC: the browser's time zone can never move a class to
 * another day.
 */

// ------------------------------------------------------------------ Dates

export type CalendarMode = "month" | "week" | "day";

export type DateRange = { start: string; end: string };

const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

/** Indexed like `Date.getUTCDay()`: 0 = Sunday. */
export const WEEKDAY_NAMES = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
];

function toUtc(date: string): Date {
  return new Date(`${date.slice(0, 10)}T00:00:00.000Z`);
}

function fromUtc(date: Date): string {
  return date.toISOString().slice(0, 10);
}

/** The calendar date of an API class date, dropping its time part. */
export function dateKey(value: string | null | undefined): string {
  return (value ?? "").slice(0, 10);
}

export function addDays(date: string, days: number): string {
  const d = toUtc(date);
  d.setUTCDate(d.getUTCDate() + days);
  return fromUtc(d);
}

/** Same day of another month, clamped to its last day (31 Jan -> 28 Feb). */
export function addMonths(date: string, months: number): string {
  const d = toUtc(date);
  const target = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + months, 1));
  const lastDay = new Date(
    Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)
  ).getUTCDate();
  target.setUTCDate(Math.min(d.getUTCDate(), lastDay));
  return fromUtc(target);
}

/** 0 = Sunday. */
export function weekdayIndex(date: string): number {
  return toUtc(date).getUTCDay();
}

/** `2027-01-04` -> `4 Jan 2027`, or "-" when there is no date. */
export function formatClassDate(value: string | null | undefined): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value ?? "");
  if (!match) return "-";
  return `${Number(match[3])} ${MONTHS[Number(match[2]) - 1].slice(0, 3)} ${match[1]}`;
}

/** `2027-01-04` -> `Monday`. */
export function weekdayName(value: string | null | undefined): string {
  const key = dateKey(value);
  return key ? WEEKDAY_NAMES[weekdayIndex(key)] : "";
}

/** `07:00 – 08:00`, or the start alone when the end is missing. */
export function formatTimeRange(
  start: string | null | undefined,
  end: string | null | undefined
): string {
  const from = start?.slice(0, 5) ?? "";
  const to = end?.slice(0, 5) ?? "";
  if (!from) return "-";
  return to ? `${from} – ${to}` : from;
}

// --------------------------------------------------------------- Calendar

/** Weeks start on Sunday, as the calendar always has. */
function startOfWeek(date: string): string {
  return addDays(date, -weekdayIndex(date));
}

/** The period itself: the calendar month, the week or the day. */
export function periodRange(mode: CalendarMode, anchor: string): DateRange {
  if (mode === "day") return { start: anchor, end: anchor };
  if (mode === "week") {
    const start = startOfWeek(anchor);
    return { start, end: addDays(start, 6) };
  }
  const start = `${anchor.slice(0, 7)}-01`;
  return { start, end: addDays(addMonths(start, 1), -1) };
}

/** Every day on screen: whole weeks for a month, so the grid has no holes. */
export function visibleDays(mode: CalendarMode, anchor: string): string[] {
  const { start, end } = periodRange(mode, anchor);
  const first = mode === "month" ? startOfWeek(start) : start;
  const last = mode === "month" ? addDays(startOfWeek(end), 6) : end;
  const days: string[] = [];
  for (let day = first; day <= last; day = addDays(day, 1)) days.push(day);
  return days;
}

export function shiftAnchor(mode: CalendarMode, anchor: string, direction: -1 | 1): string {
  if (mode === "month") return addMonths(anchor, direction);
  return addDays(anchor, (mode === "week" ? 7 : 1) * direction);
}

export function periodTitle(mode: CalendarMode, anchor: string): string {
  if (mode === "day") return `${weekdayName(anchor)}, ${formatClassDate(anchor)}`;
  if (mode === "week") {
    const { start, end } = periodRange(mode, anchor);
    return `${formatClassDate(start)} – ${formatClassDate(end)}`;
  }
  return `${MONTHS[Number(anchor.slice(5, 7)) - 1]} ${anchor.slice(0, 4)}`;
}

/**
 * Where the calendar opens when coming from the list: the date it was on, or
 * the list's own date filter when that filter does not cover it.
 */
export function anchorFromList(anchor: string, startDate: string, endDate: string): string {
  if (startDate && anchor < startDate) return startDate;
  if (endDate && anchor > endDate) return startDate || endDate;
  return anchor;
}

/** Hours the week/day grid shows: opening hours, widened to fit every class. */
export function gridHours(startTimes: Array<string | null | undefined>): number[] {
  let first = 6;
  let last = 21;
  for (const time of startTimes) {
    const hour = Number.parseInt(time ?? "", 10);
    if (Number.isNaN(hour)) continue;
    first = Math.min(first, hour);
    last = Math.max(last, hour);
  }
  return Array.from({ length: last - first + 1 }, (_, i) => first + i);
}

// --------------------------------------------------- Filtering and sorting

export type StatusTab = "all" | "active" | "upcoming" | "completed" | "cancelled";

export const STATUS_TABS: ReadonlyArray<{ key: StatusTab; label: string }> = [
  { key: "all", label: "All" },
  { key: "active", label: "Active" },
  { key: "upcoming", label: "Upcoming" },
  { key: "completed", label: "Completed" },
  { key: "cancelled", label: "Cancelled" },
];

/** Columns the API can sort by. */
export type ClassSortKey = "date" | "time" | "className" | "coach" | "location" | "status";

export type ClassSort = { key: ClassSortKey; dir: "asc" | "desc" };

export type ClassFilters = {
  search: string;
  coachId: string;
  className: string;
  branchId: string;
  /** Inclusive `YYYY-MM-DD`; list only, the calendar has its own period. */
  startDate: string;
  endDate: string;
};

export const NO_FILTERS: ClassFilters = {
  search: "",
  coachId: "",
  className: "",
  branchId: "",
  startDate: "",
  endDate: "",
};

export function hasFilters(filters: ClassFilters): boolean {
  return Object.values(filters).some((value) => value.trim() !== "");
}

/** The same column flips direction; another column starts ascending. */
export function toggleSort(current: ClassSort, key: ClassSortKey): ClassSort {
  if (current.key !== key) return { key, dir: "asc" };
  return { key, dir: current.dir === "asc" ? "desc" : "asc" };
}

export function ariaSort(
  current: ClassSort,
  key: ClassSortKey
): "ascending" | "descending" | "none" {
  if (current.key !== key) return "none";
  return current.dir === "asc" ? "ascending" : "descending";
}

/**
 * Query of `GET /class-schedules/paged`.
 *
 * Status, filters and sorting all travel to the server, which applies them to
 * the whole result set; sorting the ten rows on screen would not be a sort.
 */
export function classListQuery(options: {
  page: number;
  pageSize: number;
  status: StatusTab;
  filters: ClassFilters;
  sort: ClassSort;
}): string {
  const { page, pageSize, status, filters, sort } = options;
  const params = new URLSearchParams({ page: String(page), pageSize: String(pageSize) });
  if (status !== "all") params.set("status", status);
  for (const [name, value] of Object.entries(filters)) {
    const trimmed = value.trim();
    if (trimmed) params.set(name, trimmed);
  }
  params.set("sortBy", sort.key);
  params.set("sortDir", sort.dir);
  return params.toString();
}

type FilterableClass = {
  className: string;
  coachId?: string | null;
  branchId?: string | null;
  classDate: string;
  startTime?: string | null;
};

/** The filters the calendar shares with the list: coach, class and location. */
export function matchesSharedFilters(
  c: FilterableClass,
  filters: Pick<ClassFilters, "coachId" | "className" | "branchId">
): boolean {
  if (filters.coachId && c.coachId !== filters.coachId) return false;
  if (filters.branchId && c.branchId !== filters.branchId) return false;
  return (
    !filters.className ||
    c.className.trim().toLowerCase() === filters.className.trim().toLowerCase()
  );
}

/** Classes per `YYYY-MM-DD`, each day in start-time then name order. */
export function groupByDate<T extends FilterableClass>(classes: T[]): Map<string, T[]> {
  const byDate = new Map<string, T[]>();
  for (const c of classes) {
    const key = dateKey(c.classDate);
    if (!key) continue;
    const bucket = byDate.get(key);
    if (bucket) bucket.push(c);
    else byDate.set(key, [c]);
  }
  for (const bucket of byDate.values()) {
    bucket.sort(
      (a, b) =>
        (a.startTime ?? "").localeCompare(b.startTime ?? "") ||
        a.className.localeCompare(b.className)
    );
  }
  return byDate;
}

/** Distinct class names for the filter, ignoring case and stray spaces. */
export function classNameOptions(names: Array<string | null | undefined>): string[] {
  const byKey = new Map<string, string>();
  for (const name of names) {
    const trimmed = (name ?? "").trim();
    if (trimmed && !byKey.has(trimmed.toLowerCase())) byKey.set(trimmed.toLowerCase(), trimmed);
  }
  return [...byKey.values()].sort((a, b) => a.localeCompare(b));
}

// ----------------------------------------------------------------- Status

type StatusFlags = {
  isActive: boolean;
  isCancelled?: boolean;
  isCompleted?: boolean;
};

export type ClassStatusLabel = "Completed" | "Cancelled" | "Active" | "Inactive";

export function classStatusLabel(c: StatusFlags): ClassStatusLabel {
  if (c.isCancelled === true) return "Cancelled";
  if (c.isCompleted === true) return "Completed";
  return c.isActive ? "Active" : "Inactive";
}

/**
 * A cancelled or finished class is a record. Saving the edit form would send it
 * back as an ordinary active class, so neither can be edited or cancelled.
 */
export function isClosedClass(c: StatusFlags): boolean {
  return c.isCancelled === true || c.isCompleted === true;
}

/** `isOpenGym` from the API, or the class type on one that does not send it. */
export function isOpenGymClass(c: {
  isOpenGym?: boolean | null;
  classType?: string | null;
}): boolean {
  if (typeof c.isOpenGym === "boolean") return c.isOpenGym;
  return (c.classType ?? "").replace(/[\s_-]/g, "").toLowerCase() === "opengym";
}

// -------------------------------------------------------------- Edit scope

export type EditScope = "one" | "following";

/** "This and future classes" starts at this class, but never in the past. */
export function effectiveFromFor(occurrenceDate: string, today: string): string {
  return occurrenceDate < today ? today : occurrenceDate;
}

export type EditRequestTarget =
  | { kind: "occurrence"; id: string }
  | { kind: "series"; seriesId: string; effectiveFrom: string };

/**
 * Which endpoint an edit goes to. A class in a series needs an explicit choice:
 * without one this throws instead of guessing.
 */
export function editTarget(
  cls: { id: string; seriesId?: string | null },
  scope: EditScope | null,
  effectiveFrom: string,
  today: string
): EditRequestTarget {
  if (!cls.seriesId) return { kind: "occurrence", id: cls.id };
  if (!scope) throw new Error("Choose whether to change this class only or future classes too.");
  if (scope === "one") return { kind: "occurrence", id: cls.id };
  if (!effectiveFrom) throw new Error("Effective From is required.");
  if (effectiveFrom < today) throw new Error("Effective From cannot be in the past.");
  return { kind: "series", seriesId: cls.seriesId, effectiveFrom };
}

/** "3 bookings cancelled, 2 credits returned and 1 drop-in visit returned." */
export function cancellationSummary(result: {
  bookingsCancelled?: number;
  creditsRestored?: number;
  dropInVisitsRestored?: number;
}): string {
  const count = (n: number | undefined, one: string, many: string) =>
    `${n ?? 0} ${n === 1 ? one : many}`;
  return (
    `${count(result.bookingsCancelled, "booking", "bookings")} cancelled, ` +
    `${count(result.creditsRestored, "credit", "credits")} returned and ` +
    `${count(result.dropInVisitsRestored, "drop-in visit", "drop-in visits")} returned.`
  );
}

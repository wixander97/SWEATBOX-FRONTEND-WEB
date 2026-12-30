/**
 * Open Gym time slots: generating them, checking them and laying them out.
 *
 * Each slot is its own recurring series on the backend. The overlap check here
 * mirrors the server's so staff see the clash before saving; the server still
 * decides. Free of React and the API client so it can be unit-tested directly.
 */

/** Monday first, as the weekday picker shows them. */
export const DAY_ORDER = [1, 2, 3, 4, 5, 6, 0];

/** The server accepts this many slots in one request. */
export const MAX_SLOTS = 24;

export type SlotInput = {
  /** `HH:mm`. */
  startTime: string;
  endTime: string;
  capacity: number;
};

/** The parts of a saved Open Gym series the checks need. */
export type OpenGymSeriesLike = {
  id: string;
  branchId: string;
  roomName?: string | null;
  startTime: string;
  endTime: string;
  frequency?: string;
  /** 0 = Sunday; may be empty on a daily series. */
  daysOfWeek: number[];
  startDate?: string | null;
  endDate?: string | null;
  noEndDate?: boolean;
  isActive?: boolean;
};

/** `HH:mm[:ss]` as minutes after midnight; null when it cannot be read. */
function minutesOf(time: string): number | null {
  const match = /^(\d{1,2}):(\d{2})/.exec(time);
  if (!match) return null;
  const minutes = Number(match[1]) * 60 + Number(match[2]);
  // A slot ends the day it starts, and 24:00 is not a time the API accepts.
  return minutes < 24 * 60 ? minutes : null;
}

function timeOf(minutes: number): string {
  return `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
}

/** `07:00` -> `07:00:00`, the form the API binds. */
export function slotTimeToWire(time: string): string {
  return time.length === 5 ? `${time}:00` : time;
}

/**
 * Back-to-back slots between two times. A remainder shorter than a full slot is
 * left out: a 07:00–18:00 range every 2 hours ends at 17:00.
 */
export function generateSlots(
  from: string,
  to: string,
  everyMinutes: number,
  capacity: number
): SlotInput[] {
  const start = minutesOf(from);
  const end = minutesOf(to);
  if (start == null || end == null || !(everyMinutes > 0)) return [];
  const slots: SlotInput[] = [];
  for (let at = start; at + everyMinutes <= end; at += everyMinutes) {
    slots.push({ startTime: timeOf(at), endTime: timeOf(at + everyMinutes), capacity });
  }
  return slots;
}

/** Slots that only touch (one ends when the next starts) do not overlap. */
export function timesOverlap(
  a: Pick<SlotInput, "startTime" | "endTime">,
  b: Pick<SlotInput, "startTime" | "endTime">
): boolean {
  return a.startTime.slice(0, 5) < b.endTime.slice(0, 5) && b.startTime.slice(0, 5) < a.endTime.slice(0, 5);
}

/** The weekdays a slot runs on; a daily series runs on all of them. */
export function runsOn(series: Pick<OpenGymSeriesLike, "frequency" | "daysOfWeek">): number[] {
  return series.frequency?.toLowerCase() === "daily" ? [...DAY_ORDER] : series.daysOfWeek;
}

const sameLocation = (a?: string | null, b?: string | null) =>
  (a ?? "").trim().toLowerCase() === (b ?? "").trim().toLowerCase();

export type SlotPlan = {
  branchId: string;
  roomName: string;
  daysOfWeek: number[];
  beginDate: string;
  /** Blank = no end date. */
  until: string;
};

/**
 * The first problem per slot row, indexed like `slots`; null when it is fine.
 *
 * `ignoreId` leaves out the series being edited, which always overlaps itself.
 */
export function slotProblems(
  slots: SlotInput[],
  plan: SlotPlan,
  existing: OpenGymSeriesLike[],
  ignoreId?: string
): Array<string | null> {
  const neighbours = existing.filter(
    (s) =>
      s.id !== ignoreId &&
      s.isActive !== false &&
      s.branchId === plan.branchId &&
      sameLocation(s.roomName, plan.roomName) &&
      runsOn(s).some((day) => plan.daysOfWeek.includes(day)) &&
      // Two series that never run in the same period cannot clash.
      (s.noEndDate || !s.endDate || s.endDate.slice(0, 10) >= plan.beginDate) &&
      (!plan.until || !s.startDate || s.startDate.slice(0, 10) <= plan.until)
  );

  return slots.map((slot, index) => {
    const start = minutesOf(slot.startTime);
    const end = minutesOf(slot.endTime);
    if (start == null || end == null) return "Set a start and an end time.";
    if (end <= start) return "The end time must be after the start time.";
    if (!(slot.capacity >= 1)) return "Capacity must be at least 1.";
    const twin = slots.findIndex((other, i) => i !== index && timesOverlap(slot, other));
    if (twin >= 0) return `Overlaps slot ${twin + 1} in this form.`;
    const clash = neighbours.find((s) => timesOverlap(slot, s));
    if (clash) {
      return `Overlaps the existing ${clash.startTime.slice(0, 5)}–${clash.endTime.slice(0, 5)} slot at this location.`;
    }
    return null;
  });
}

/** What is wrong with the shared part of the form, or null. */
export function planProblem(plan: SlotPlan & { coachId: string }): string | null {
  if (!plan.branchId) return "Choose a branch.";
  if (!plan.roomName.trim()) return "Enter a location.";
  if (!plan.coachId) return "Choose the coach on duty.";
  if (plan.daysOfWeek.length === 0) return "Choose at least one weekday.";
  if (!plan.beginDate) return "Choose the begin date.";
  if (plan.until && plan.until < plan.beginDate) {
    return "The end date must be on or after the begin date.";
  }
  return null;
}

export type WeekdayGroup<T> = {
  day: number;
  branches: Array<{ branchId: string; branchName: string; slots: T[] }>;
};

/**
 * Slots by weekday, then branch, in time order. A slot that runs on several
 * weekdays appears under each of them.
 */
export function groupSlots<T extends OpenGymSeriesLike & { branchName?: string | null }>(
  series: T[]
): WeekdayGroup<T>[] {
  return DAY_ORDER.flatMap((day) => {
    const onDay = series.filter((s) => runsOn(s).includes(day));
    if (onDay.length === 0) return [];
    const byBranch = new Map<string, { branchId: string; branchName: string; slots: T[] }>();
    for (const slot of onDay) {
      const group = byBranch.get(slot.branchId) ?? {
        branchId: slot.branchId,
        branchName: slot.branchName || "Unknown branch",
        slots: [],
      };
      group.slots.push(slot);
      byBranch.set(slot.branchId, group);
    }
    const branches = [...byBranch.values()].sort((a, b) =>
      a.branchName.localeCompare(b.branchName)
    );
    for (const branch of branches) {
      branch.slots.sort((a, b) => a.startTime.localeCompare(b.startTime));
    }
    return [{ day, branches }];
  });
}

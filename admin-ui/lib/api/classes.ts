import type { DropInProduct } from "./drop-in";
import { readPage, type PageInfo } from "./client";
import { ApiError, apiDelete, apiGet, apiPatch, apiPost, apiPut, toList, type PagedResponse, type RequestOptions } from "./http";
import type {
  AssistantCoachAssignment,
  AssistantCoachSelection,
} from "@/lib/class-schedules";
import type { ApiClass } from "@/components/admin/classes/classes.types";
import {
  expandRecurrence,
  isRepeating,
  validateFiniteRecurrence,
  type RecurrenceFrequency,
  type RecurrenceRule,
} from "@/lib/classes/recurrence";

export type { ApiClass };

/** Body accepted by `POST/PUT /api/v1/class-schedules`. */
export type ClassSchedulePayload = {
  className: string;
  coachId: string;
  classDate: string;
  startTime: string;
  /** Still sent so older backends keep working; newer ones derive it. */
  endTime: string;
  /** When present the backend sets endTime = startTime + duration. */
  durationMinutes?: number;
  capacity: number;
  branchId: string;
  roomName: string;
  description: string;
  classType: string;
  difficultyLevel: string;
  isActive: boolean;
  /**
   * Assistant coaches on the occurrence. Create sends only who they are;
   * update may also carry each seat's rate tier.
   */
  assistantCoaches?: Array<AssistantCoachSelection | AssistantCoachAssignment>;
  /** Update only: the primary coach's rate tier; null means branch default. */
  coachRateTierId?: string | null;
};

/** One page of the class list; build `query` with `classListQuery`. */
export async function listClassSchedulesPage(
  query: string,
  pageSize: number
): Promise<PageInfo<ApiClass>> {
  const payload = await apiGet<ApiClass[] | PagedResponse<ApiClass>>(
    `/api/v1/class-schedules/paged?${query}`,
    { errorMessage: "Failed to load class schedules" }
  );
  return readPage(payload, pageSize);
}

/** Every class between two inclusive `YYYY-MM-DD` dates. */
export async function listClassSchedulesInRange(
  range: { start: string; end: string },
  filters: { branchId?: string; coachId?: string } = {}
): Promise<ApiClass[]> {
  const query = new URLSearchParams({ startDate: range.start, endDate: range.end });
  if (filters.branchId) query.set("branchId", filters.branchId);
  if (filters.coachId) query.set("coachId", filters.coachId);
  const payload = await apiGet<ApiClass[] | PagedResponse<ApiClass>>(
    `/api/v1/class-schedules/date-range?${query}`,
    { errorMessage: "Failed to load class schedules" }
  );
  return toList(payload);
}

export async function listUpcomingClassSchedules(
  options?: RequestOptions
): Promise<ApiClass[]> {
  const payload = await apiGet<ApiClass[] | PagedResponse<ApiClass>>(
    "/api/v1/class-schedules/upcoming?page=1&pageSize=200",
    { errorMessage: "Failed to load class schedules", ...options }
  );
  return toList(payload);
}

/** Every class on one day, `date` being `YYYY-MM-DD`. */
export async function listClassSchedulesOn(date: string): Promise<ApiClass[]> {
  const query = new URLSearchParams({ date: toIsoClassDate(date) });
  const payload = await apiGet<ApiClass[] | PagedResponse<ApiClass>>(
    `/api/v1/class-schedules/date?${query}`,
    { errorMessage: "Failed to load today's classes" }
  );
  return toList(payload);
}

export function getClassSchedule(id: string, options?: RequestOptions): Promise<ApiClass> {
  return apiGet<ApiClass>(`/api/v1/class-schedules/${encodeURIComponent(id)}`, {
    errorMessage: "Failed to load class details",
    ...options,
  });
}

export function createClassSchedule(
  body: ClassSchedulePayload,
  options?: RequestOptions
): Promise<ApiClass> {
  return apiPost<ApiClass>("/api/v1/class-schedules", body, {
    errorMessage: "Failed to create class",
    ...options,
  });
}

/** Edit ONE class; the rest of its series is untouched. */
export function updateClassSchedule(id: string, body: ClassSchedulePayload): Promise<unknown> {
  return apiPut(`/api/v1/class-schedules/${encodeURIComponent(id)}`, body, {
    errorMessage: "Failed to update class",
  });
}

/** What a cancellation gave back; the counts are absent on an older API. */
export type CancelClassResult = {
  message?: string;
  bookingsCancelled?: number;
  creditsRestored?: number;
  dropInVisitsRestored?: number;
};

/** Cancel ONE class, never its series. The body is the bare reason string. */
export function cancelClassSchedule(id: string, reason: string): Promise<CancelClassResult> {
  return apiPatch<CancelClassResult>(
    `/api/v1/class-schedules/${encodeURIComponent(id)}/cancel`,
    reason,
    { errorMessage: "Failed to cancel class" }
  );
}

export type CancelDayResult = CancelClassResult & {
  classesCancelled: number;
  skipped?: Array<{ id: string; className: string; reason: string }>;
};

/** Gym holiday: cancel every class on `date`, at one branch or all of them. */
export function cancelClassDay(body: {
  date: string;
  branchId?: string;
  reason: string;
}): Promise<CancelDayResult> {
  return apiPost<CancelDayResult>("/api/v1/class-schedules/cancel-day", body, {
    errorMessage: "Failed to cancel the classes",
  });
}

/** Refused with 400 once the class has any booking or attendance history. */
export function deleteClassSchedule(id: string): Promise<unknown> {
  return apiDelete(`/api/v1/class-schedules/${encodeURIComponent(id)}`, {
    errorMessage: "Failed to delete class",
  });
}

/** Convert a `YYYY-MM-DD` form value to the ISO UTC string the backend expects. */
export function toIsoClassDate(value: string): string {
  if (!value) return "";
  return new Date(`${value}T00:00:00.000Z`).toISOString();
}

/** `ClassSeriesResult` returned by every series endpoint. */
export type ClassSeriesResult = {
  seriesId: string;
  created: number;
  updated: number;
  removed: number;
  keptWithBookings: number;
  generatedThrough?: string | null;
  /** Ready-to-show summary, e.g. "9 classes created through 04 Dec 2026. ..." */
  message: string;
};

/** `ClassSeriesResponse` from `GET /api/v1/class-schedules/series/{id}`. */
export type ClassSeries = {
  id: string;
  className: string;
  coachId: string;
  coachName?: string | null;
  branchId: string;
  branchName?: string | null;
  startTime: string;
  endTime: string;
  durationMinutes: number;
  capacity: number;
  roomName?: string | null;
  description?: string | null;
  classType?: string | null;
  difficultyLevel?: string | null;
  assistantCoachIds: string[];
  frequency: Exclude<RecurrenceFrequency, "none">;
  /** JS numbering, 0 = Sunday. */
  daysOfWeek: number[];
  startDate: string;
  endDate?: string | null;
  noEndDate: boolean;
  generatedThrough?: string | null;
  parentSeriesId?: string | null;
  isActive: boolean;
};

/** The rule a series repeats on, in the shape the class form edits. */
export function seriesToRecurrence(series: ClassSeries): RecurrenceRule {
  return {
    frequency: series.frequency,
    daysOfWeek: [...series.daysOfWeek].sort((a, b) => a - b),
    until: series.endDate ? series.endDate.slice(0, 10) : "",
    noEndDate: series.noEndDate || !series.endDate,
  };
}

/** The `recurrence` object accepted by the series endpoints. */
function recurrenceBody(rule: RecurrenceRule) {
  return {
    frequency: rule.frequency,
    daysOfWeek: rule.daysOfWeek,
    until: rule.noEndDate ? null : rule.until || null,
    noEndDate: rule.noEndDate,
  };
}

export function getClassSeries(seriesId: string, options?: RequestOptions): Promise<ClassSeries> {
  return apiGet<ClassSeries>(
    `/api/v1/class-schedules/series/${encodeURIComponent(seriesId)}`,
    { errorMessage: "Failed to load recurring class", ...options }
  );
}

/**
 * Edit a series from `effectiveFrom` (`YYYY-MM-DD`) on. Earlier classes are
 * untouched; the backend may answer with a new series id when it splits.
 */
export function updateClassSeries(
  seriesId: string,
  base: ClassSchedulePayload,
  rule: RecurrenceRule,
  effectiveFrom: string
): Promise<ClassSeriesResult> {
  return apiPut<ClassSeriesResult>(
    `/api/v1/class-schedules/series/${encodeURIComponent(seriesId)}`,
    {
      ...base,
      classDate: toIsoClassDate(effectiveFrom),
      effectiveFrom: toIsoClassDate(effectiveFrom),
      recurrence: recurrenceBody(rule),
    },
    { errorMessage: "Failed to update recurring class" }
  );
}

/** Stop a series after `lastDate` (`YYYY-MM-DD`, inclusive). */
export function endClassSeries(seriesId: string, lastDate: string): Promise<ClassSeriesResult> {
  return apiPost<ClassSeriesResult>(
    `/api/v1/class-schedules/series/${encodeURIComponent(seriesId)}/end`,
    { lastDate },
    { errorMessage: "Failed to end recurring class" }
  );
}

/** Pause a series (removes its unbooked future classes) or resume it. */
export function setClassSeriesActive(
  seriesId: string,
  isActive: boolean
): Promise<ClassSeriesResult> {
  return apiPatch<ClassSeriesResult>(
    `/api/v1/class-schedules/series/${encodeURIComponent(seriesId)}/active`,
    { isActive },
    { errorMessage: "Failed to update recurring class" }
  );
}

/** Remove a series and its unbooked future classes; past and booked ones stay. */
export function deleteClassSeries(seriesId: string): Promise<ClassSeriesResult> {
  return apiDelete<ClassSeriesResult>(
    `/api/v1/class-schedules/series/${encodeURIComponent(seriesId)}`,
    { errorMessage: "Failed to remove recurring class" }
  );
}

/** Open Gym time slots; each one is its own recurring series. */
export async function listOpenGymSeries(branchId?: string): Promise<ClassSeries[]> {
  const query = branchId ? `?${new URLSearchParams({ branchId })}` : "";
  const payload = await apiGet<ClassSeries[] | PagedResponse<ClassSeries>>(
    `/api/v1/class-schedules/open-gym${query}`,
    { errorMessage: "Failed to load Open Gym slots" }
  );
  return toList(payload);
}

export type CreateOpenGymRequest = {
  name: string;
  branchId: string;
  coachId: string;
  roomName: string;
  description: string;
  beginDate: string;
  daysOfWeek: number[];
  noEndDate: boolean;
  until?: string;
  slots: Array<{ startTime: string; endTime: string; capacity: number }>;
};

/** All slots are created or none. */
export function createOpenGymSlots(
  body: CreateOpenGymRequest
): Promise<{ message?: string; created?: number }> {
  return apiPost("/api/v1/class-schedules/open-gym", body, {
    errorMessage: "Failed to create Open Gym slots",
  });
}

export type RecurringCreateResult = {
  /** Dates that were persisted successfully (fallback path only). */
  created: string[];
  /** Dates that failed, with the backend message. */
  failed: Array<{ date: string; message: string }>;
  /** How the series was persisted. */
  mode: "series-endpoint" | "per-occurrence";
  /** The backend's summary when the series endpoint handled it. */
  series?: ClassSeriesResult;
};

/**
 * Create a recurring class.
 *
 * Preferred path is a single `POST /api/v1/class-schedules/recurring` call: the
 * backend owns the series and generates classes a rolling window ahead, so the
 * rule may have no end date. On an older backend without that endpoint, a rule
 * with a finite end date is expanded here and each occurrence is created
 * through `POST /api/v1/class-schedules`; "No end date" cannot be emulated.
 */
export async function createRecurringClassSchedules(
  base: ClassSchedulePayload,
  rule: RecurrenceRule,
  startDate: string,
  onProgress?: (done: number, total: number) => void
): Promise<RecurringCreateResult> {
  try {
    const series = await apiPost<ClassSeriesResult>(
      "/api/v1/class-schedules/recurring",
      {
        ...base,
        classDate: toIsoClassDate(startDate),
        recurrence: recurrenceBody(rule),
      },
      { errorMessage: "Failed to create recurring class" }
    );
    return { created: [], failed: [], mode: "series-endpoint", series };
  } catch (err) {
    if (!(err instanceof ApiError) || !err.isNotImplemented) throw err;
  }

  if (rule.noEndDate) {
    throw new Error(
      "No end date needs the updated API, which this server does not have yet. Choose an end date instead."
    );
  }
  const check = validateFiniteRecurrence(rule, startDate);
  if (!check.ok) throw new Error(check.message);

  const dates = isRepeating(rule) ? expandRecurrence(rule, startDate) : [startDate];
  const created: string[] = [];
  const failed: Array<{ date: string; message: string }> = [];
  // Sequential on purpose: keeps the backend's per-class validation meaningful
  // and stops a slip in the rule from firing 180 parallel writes.
  for (const date of dates) {
    try {
      await createClassSchedule({ ...base, classDate: toIsoClassDate(date) });
      created.push(date);
    } catch (err) {
      failed.push({
        date,
        message: err instanceof Error ? err.message : "Failed to create schedule",
      });
    }
    onProgress?.(created.length + failed.length, dates.length);
  }
  return { created, failed, mode: "per-occurrence" };
}

/** `ClassBookingResponse` from `/api/v1/class-bookings/...`. */
export type ClassBooking = {
  id: string;
  memberId: string;
  memberName?: string | null;
  branchId?: string | null;
  branchName?: string | null;
  classScheduleId: string;
  className?: string | null;
  coachName?: string | null;
  classDate?: string | null;
  startTime?: string | null;
  endTime?: string | null;
  bookingDate?: string | null;
  bookingStatus?: string | null;
  isCancelled?: boolean;
};

/**
 * Book a member into a class through the existing booking business logic.
 *
 * `ClassBookingService.CreateBookingAsync` enforces all of it backend-side:
 * the membership must be active, paid and unexpired, credits (minus already
 * reserved ones) must be available, and the class must be active, uncancelled
 * and not yet started. The endpoint answers with a message, not the booking.
 */
export function createClassBooking(
  body: { memberId: string; classScheduleId: string },
  options?: RequestOptions
): Promise<{ message?: string }> {
  return apiPost<{ message?: string }>("/api/v1/class-bookings", body, {
    errorMessage: "Failed to book class",
    ...options,
  });
}

/** Upcoming bookings for a member — the backend already filters by date. */
export async function listMemberUpcomingBookings(
  memberId: string,
  options?: RequestOptions
): Promise<ClassBooking[]> {
  const payload = await apiGet<ClassBooking[] | PagedResponse<ClassBooking>>(
    `/api/v1/class-bookings/member/${encodeURIComponent(memberId)}/upcoming`,
    { errorMessage: "Failed to load upcoming bookings", ...options }
  );
  return toList(payload);
}

/**
 * Cancel a booking for a member. The backend refuses within three hours of the
 * class and once the member attended or was a no-show.
 */
export function cancelClassBooking(bookingId: string): Promise<{ message?: string }> {
  return apiPatch<{ message?: string }>(
    `/api/v1/class-bookings/${encodeURIComponent(bookingId)}/cancel`,
    undefined,
    { errorMessage: "Failed to cancel the booking" }
  );
}

/**
 * End a class. Anyone still "Booked" becomes a no-show and forfeits the credit
 * or drop-in visit the booking held.
 */
export function finishClass(classScheduleId: string): Promise<{ message?: string }> {
  return apiPost<{ message?: string }>(
    `/api/v1/class-schedules/${encodeURIComponent(classScheduleId)}/finish`,
    undefined,
    { errorMessage: "Failed to finish the class" }
  );
}

/** `ClassEntitlementResponse`: how a member would attend one class. */
export type ClassEntitlement = {
  /** HomeMembership, BranchMembership, DropIn or None. */
  entitlementType: string;
  canBook: boolean;
  alreadyBooked: boolean;
  /** No access at the class branch, and a drop-in would give it. */
  requiresDropInPurchase: boolean;
  /** What this member can buy for the class, at the price they will pay. */
  dropInOptions?: DropInProduct[] | null;
  message: string;
  /** This booking costs nothing and has no weekly cap. */
  isUnlimited?: boolean;
  /** 0 or 1; 1 for a drop-in visit too. */
  creditsRequired?: number;
  remainingCredits?: number | null;
  /** For the week of that class. */
  weeklyBookingLimit?: number | null;
  weeklyBookingsRemaining?: number | null;
};

export function getClassEntitlement(
  memberId: string,
  classScheduleId: string
): Promise<ClassEntitlement> {
  const query = new URLSearchParams({ memberId, classScheduleId });
  return apiGet<ClassEntitlement>(`/api/v1/class-bookings/entitlement?${query}`, {
    errorMessage: "Failed to check the member's access",
  });
}

/** Attendees of one class (`GET /api/v1/class-bookings/class/{id}`). */
export async function listBookingsForSchedule(
  classScheduleId: string,
  options?: RequestOptions
): Promise<ClassBooking[]> {
  const payload = await apiGet<ClassBooking[] | PagedResponse<ClassBooking>>(
    `/api/v1/class-bookings/class/${encodeURIComponent(classScheduleId)}`,
    { errorMessage: "Failed to load class participants", ...options }
  );
  return toList(payload);
}

export function bookedCountOf(c: ApiClass): number {
  if (c.bookedCount != null) return c.bookedCount;
  const capacity = c.capacity ?? 0;
  if (c.remainingSlots == null) return 0;
  return Math.max(0, capacity - c.remainingSlots);
}

export function remainingSlotsOf(c: ApiClass): number {
  if (c.remainingSlots != null) return c.remainingSlots;
  return Math.max(0, (c.capacity ?? 0) - bookedCountOf(c));
}

/** A class is bookable when it is active, not cancelled/completed and has room. */
export function isBookable(c: ApiClass): boolean {
  if (c.isCancelled || c.isCompleted) return false;
  if (c.isActive === false) return false;
  return remainingSlotsOf(c) > 0;
}

/**
 * Admin bypass for the coach QR scan.
 *
 * A class session is switched on backend-side by `POST /api/v1/attendance/coach-scan`
 * — the endpoint the coach's own QR normally hits — which is what flips
 * `isSessionActive` and lets member check-ins land on that schedule. When the
 * coach cannot scan (lost QR, dead tablet, coach already teaching), the front
 * desk otherwise has to key the two GUIDs into the manual Barcode Scanner page.
 *
 * This is the same call with the ids read straight off the schedule, so there
 * is no second activation path and no backend change behind it: whatever the
 * coach scan does — attendance row, payroll, session state — happens here too.
 */
export async function activateClassSession(
  body: { coachId: string; classScheduleId: string },
  options?: RequestOptions
): Promise<{ message?: string }> {
  const result = await apiPost<{ success?: boolean; message?: string }>(
    "/api/v1/attendance/coach-scan",
    body,
    { errorMessage: "Failed to activate class session", ...options }
  );
  // The endpoint refuses with 200 and `success: false`.
  if (result?.success === false) {
    throw new ApiError(result.message || "Failed to activate class session", 200, result);
  }
  return result;
}

/** Why a schedule cannot be activated, or `null` when it can. */
export function sessionActivationBlocker(c: ApiClass): string | null {
  if (c.isSessionActive) return "The session for this class is already active.";
  if (c.isCancelled) return "This class has been cancelled.";
  if (c.isCompleted) return "This class has already finished.";
  if (c.isActive === false) return "This class is inactive — activate it first via Edit.";
  if (!c.coachId) return "This class has no coach assigned, so the session cannot be activated.";
  return null;
}

import { ApiError, apiPost, errorMessageOf } from "@/lib/api/http";
import { scanRequestProblem, type ScanRequest } from "./resolve-scan";

export type ScanOutcome = {
  ok: boolean;
  message: string;
  raw: unknown;
};

/** Coach, Member or PT: which check-in a scan is sent to. */
export type ManualMode = "coach" | "member" | "pt";

export type ManualScanFields = {
  /** Coach mode: coachId; Member mode: memberCode; PT mode: memberId. */
  scanValue: string;
  classScheduleId?: string;
  branchId?: string;
  /** PT mode only. */
  ptSessionId?: string;
};

const FALLBACK_SUCCESS: Record<ManualMode, string> = {
  coach: "Class session activated.",
  member: "Attendance recorded.",
  pt: "PT session check-in recorded.",
};

function endpointFor({ mode, fields }: ScanRequest): { path: string; body: unknown } {
  const value = fields.scanValue.trim();
  const classScheduleId = fields.classScheduleId?.trim();
  switch (mode) {
    case "coach":
      return {
        path: "/api/v1/attendance/coach-scan",
        body: { coachId: value, classScheduleId },
      };
    case "pt":
      return {
        path: "/api/v1/pt-sessions/checkin",
        body: { ptSessionId: fields.ptSessionId?.trim(), memberId: value },
      };
    case "member":
      return {
        path: "/api/v1/attendance/member-scan",
        body: { memberCode: value, branchId: fields.branchId, classScheduleId },
      };
  }
}

/**
 * Sends one scan. Never throws: every failure comes back as an outcome.
 *
 * The attendance endpoints refuse with **200 and `success: false`** ("Member
 * not found", "Attendance already recorded", "Unauthorized coach"), so the
 * status code alone says nothing about whether anyone was checked in.
 */
export async function dispatchScan(request: ScanRequest): Promise<ScanOutcome> {
  const problem = scanRequestProblem(request);
  if (problem) return { ok: false, message: problem, raw: null };

  const { path, body } = endpointFor(request);
  try {
    const data = await apiPost<{ success?: boolean; message?: string } | null>(path, body, {
      errorMessage: "The scan could not be processed.",
    });
    const ok = data?.success !== false;
    const message =
      data?.message?.trim() ||
      (ok ? FALLBACK_SUCCESS[request.mode] : "The check-in was refused.");
    return { ok, message, raw: data };
  } catch (err) {
    return failedOutcome(err);
  }
}

/** A thrown lookup or check-in as something to show at the desk. */
export function failedOutcome(err: unknown): ScanOutcome {
  if (err instanceof ApiError) {
    const message =
      err.status === 401
        ? "Session expired — redirecting to login."
        : err.status === 403
          ? "Your role is not allowed to record this check-in."
          : errorMessageOf(err, "The scan could not be processed.");
    return { ok: false, message, raw: err.body ?? err.status };
  }
  // The request may have reached the server, so do not claim it did not.
  return {
    ok: false,
    message: "No answer from the server. Check the connection, then scan again.",
    raw: String(err),
  };
}

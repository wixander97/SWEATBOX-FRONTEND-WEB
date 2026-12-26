import type { ManualMode, ManualScanFields } from "./dispatch";
import type { ScanIntent } from "./parse-scan";

/** What this desk is checking people into when a code does not say. */
export type ScanStation = {
  branchId: string;
  /** The class whose session was last activated, or typed in by staff. */
  classScheduleId: string;
};

export type ScanRequest = { mode: ManualMode; fields: ManualScanFields };

/**
 * The request a scanned code stands for.
 *
 * A member QR may carry its own branch and class, and those win. A plain
 * member code carries neither, so it falls back to the station.
 */
export function resolveScan(
  intent: Exclude<ScanIntent, { type: "invalid" }>,
  station: ScanStation
): ScanRequest {
  if (intent.type === "coach") {
    return {
      mode: "coach",
      fields: { scanValue: intent.coachId, classScheduleId: intent.classScheduleId },
    };
  }
  if (intent.type === "pt") {
    return {
      mode: "pt",
      fields: { scanValue: intent.memberId, ptSessionId: intent.ptSessionId },
    };
  }
  return {
    mode: "member",
    fields: {
      scanValue: intent.memberCode,
      branchId: intent.branchId || station.branchId,
      classScheduleId: intent.classScheduleId || station.classScheduleId,
    },
  };
}

const GUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Why the API could not accept this request, or null when it can be sent. */
export function scanRequestProblem({ mode, fields }: ScanRequest): string | null {
  const value = fields.scanValue.trim();
  const classId = fields.classScheduleId?.trim() ?? "";

  if (mode === "pt") {
    if (!GUID.test(fields.ptSessionId?.trim() ?? "")) return "A valid PT session ID is required.";
    return GUID.test(value) ? null : "A valid member ID is required for a PT check-in.";
  }
  if (mode === "coach") {
    if (!GUID.test(value)) return "A valid coach ID is required.";
    return GUID.test(classId) ? null : "A valid class schedule ID is required.";
  }
  if (!value) return "Member code is required.";
  if (!fields.branchId) return "Select a branch before checking members in.";
  if (!classId) {
    return "This code does not name a class. Scan the coach QR first, or enter the class schedule ID.";
  }
  return GUID.test(classId) ? null : "The class schedule ID is not valid.";
}

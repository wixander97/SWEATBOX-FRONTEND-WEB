/**
 * Reads what a scanned code says. Nothing is looked up here: a field the code
 * does not carry is simply absent, and `check-in.ts` resolves it.
 *
 * Supported formats (in priority order):
 *   1. Explicit prefix:
 *        COACH|<coachId>[|<classScheduleId>]
 *        MEMBER|<memberCode>
 *        PT|<ptSessionId>[|<memberId>]     (also PTCHECKIN|…)
 *   2. JSON payload:
 *        {"coachId":"…","classScheduleId":"…"}   the coach portal's QR
 *        {"ptSessionId":"…","memberId":"…"}
 *        {"memberCode":"…","branchId":"…","classScheduleId":"…"}
 *      Only the first field of each is required.
 *   3. Any other non-empty string → member code
 */

export type CoachScanIntent = {
  type: "coach";
  coachId: string;
  classScheduleId?: string;
};

export type MemberScanIntent = {
  type: "member";
  memberCode: string;
  branchId?: string;
  classScheduleId?: string;
};

export type PtScanIntent = {
  type: "pt";
  ptSessionId: string;
  memberId?: string;
};

export type InvalidScanIntent = {
  type: "invalid";
  reason: string;
};

/** A code that says who or what it is for. */
export type CheckInIntent = CoachScanIntent | MemberScanIntent | PtScanIntent;
export type ScanIntent = CheckInIntent | InvalidScanIntent;

const invalid = (reason: string): InvalidScanIntent => ({ type: "invalid", reason });

export function parseScan(raw: string): ScanIntent {
  const value = raw.trim();
  if (!value) return invalid("Empty scan.");

  // 1. Explicit prefix format.
  const [prefix, first, second] = value.split("|").map((part) => part.trim());
  if (value.includes("|")) {
    switch (prefix.toUpperCase()) {
      case "COACH":
        return first
          ? { type: "coach", coachId: first, classScheduleId: second || undefined }
          : invalid("Coach QR is malformed (expected COACH|coachId|classScheduleId).");
      case "MEMBER":
        return first
          ? { type: "member", memberCode: first }
          : invalid("Member QR is malformed (expected MEMBER|code).");
      case "PT":
      case "PTCHECKIN":
        return first
          ? { type: "pt", ptSessionId: first, memberId: second || undefined }
          : invalid("PT QR is malformed (expected PT|ptSessionId|memberId).");
    }
  }

  // 2. JSON payload.
  if (value.startsWith("{")) {
    let payload: Record<string, unknown>;
    try {
      payload = JSON.parse(value) as Record<string, unknown>;
    } catch {
      return invalid("QR JSON could not be parsed.");
    }
    const read = (key: string) => String(payload[key] ?? "").trim() || undefined;

    const classScheduleId = read("classScheduleId");
    const memberCode = read("memberCode");
    const ptSessionId = read("ptSessionId");
    const coachId = read("coachId");
    if (ptSessionId) return { type: "pt", ptSessionId, memberId: read("memberId") };
    // A member's booking may name its coach too; the member code decides.
    if (memberCode) return { type: "member", memberCode, branchId: read("branchId"), classScheduleId };
    if (coachId) return { type: "coach", coachId, classScheduleId };
    return invalid("QR JSON is missing required fields.");
  }

  // 3. Plain member code.
  return { type: "member", memberCode: value };
}

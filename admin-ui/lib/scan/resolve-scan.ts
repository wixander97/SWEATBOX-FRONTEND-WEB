import type { ApiClass } from "@/lib/api/classes";
import type { PtSession, PtSessionParticipant } from "@/components/admin/pt/pt-types";
import type { ManualMode, ManualScanFields } from "./dispatch";

export type ScanRequest = { mode: ManualMode; fields: ManualScanFields };

export type ScanOption = {
  id: string;
  /** What staff pick, e.g. "Morning HIIT · 07:00–08:00". */
  label: string;
  request: ScanRequest;
};

/**
 * What to do with a scan once everything known about it is on the table.
 *
 * Attendance spends credits, so nothing here picks between equals: one match is
 * sent, several are put to staff, none is refused with the reason.
 */
export type Resolution =
  | { kind: "send"; request: ScanRequest; detail?: string }
  | { kind: "choose"; question: string; options: ScanOption[] }
  | { kind: "refuse"; message: string };

const refuse = (message: string): Resolution => ({ kind: "refuse", message });

const GUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isGuid = (value: string | null | undefined) => GUID.test(value?.trim() ?? "");

export const sameId = (a: string | null | undefined, b: string | null | undefined) =>
  !!a && !!b && a.trim().toLowerCase() === b.trim().toLowerCase();

const hhmm = (time: string) => time.slice(0, 5);

export function classLabel(c: ApiClass): string {
  return `${c.className} · ${hhmm(c.startTime)}–${hhmm(c.endTime)}`;
}

/**
 * Today's classes that can still take a check-in. `now` is Jakarta `HH:mm`,
 * the clock class times are stored in. The backend completes a class as soon as
 * it ends, but on a timer, so an ended one can still be listed as open.
 */
function stillOn(classes: ApiClass[], now: string): ApiClass[] {
  return classes.filter(
    (c) => !c.isCancelled && !c.isCompleted && c.isActive !== false && hhmm(c.endTime) > now
  );
}

const coachRequest = (c: ApiClass): ScanRequest => ({
  mode: "coach",
  fields: { scanValue: c.coachId, classScheduleId: c.id },
});

/** A coach code that does not name a class: today's classes decide. */
export function resolveCoach(
  coachId: string,
  branchId: string,
  today: ApiClass[],
  now: string
): Resolution {
  // Only the primary coach may open a class; the API refuses assistants.
  const remaining = stillOn(today, now);
  const teaching = remaining.filter((c) => sameId(c.coachId, coachId));
  const here = teaching.filter((c) => sameId(c.branchId, branchId));

  // Opening a session closes the others at its branch, so a class that is not
  // next in line may not be opened on a guess.
  const isNext =
    here.length === 1 &&
    !remaining.some((c) => sameId(c.branchId, branchId) && hhmm(c.startTime) < hhmm(here[0].startTime));

  if (isNext) {
    return { kind: "send", request: coachRequest(here[0]), detail: classLabel(here[0]) };
  }
  if (here.length > 0) {
    return {
      kind: "choose",
      question:
        here.length > 1
          ? "This coach has more than one class left today. Which one is starting?"
          : "Another class at this branch comes first. Opening this one closes any session still running.",
      options: here.map((c) => ({ id: c.id, label: classLabel(c), request: coachRequest(c) })),
    };
  }
  return refuse(
    teaching.length > 0
      ? `Wrong branch: this coach's class today is at ${teaching[0].branchName || "another branch"}.`
      : "This coach has no class left today."
  );
}

/** A coach code that names its class, as the coach portal's QR does. */
export function resolveCoachClass(
  coachId: string,
  branchId: string,
  c: ApiClass,
  todayDate: string
): Resolution {
  if (!sameId(c.branchId, branchId)) {
    return refuse(`Wrong branch: ${classLabel(c)} is at ${c.branchName || "another branch"}.`);
  }
  if (c.isCancelled) return refuse(`${classLabel(c)} was cancelled.`);
  if (c.isCompleted) return refuse(`${classLabel(c)} has already finished.`);

  // The scanned coach is sent as read: the API decides whether they may open it.
  const request: ScanRequest = {
    mode: "coach",
    fields: { scanValue: coachId, classScheduleId: c.id },
  };
  const date = c.classDate.slice(0, 10);
  if (date !== todayDate) {
    return {
      kind: "choose",
      question: `This code is for a class on ${date}, not today. Opening it closes any session still running.`,
      options: [{ id: c.id, label: `${classLabel(c)} · ${date}`, request }],
    };
  }
  return { kind: "send", request, detail: classLabel(c) };
}

const memberRequest = (memberCode: string, branchId: string, classScheduleId: string): ScanRequest => ({
  mode: "member",
  fields: { scanValue: memberCode, branchId, classScheduleId },
});

/** The classes at this branch whose session a coach has opened. */
export function openSessions(branchId: string, today: ApiClass[], now: string): ApiClass[] {
  return stillOn(today, now).filter((c) => c.isSessionActive && sameId(c.branchId, branchId));
}

/**
 * A member code that does not name a class: the open session decides.
 *
 * `bookedClassIds` is only needed to tell several open sessions apart. Whether
 * the member may attend is always the backend's answer.
 */
export function resolveMember(
  memberCode: string,
  branchId: string,
  open: ApiClass[],
  bookedClassIds: string[]
): Resolution {
  if (open.length === 0) {
    return refuse(
      "No class session is open at this branch. The coach has to check in before members can."
    );
  }
  const booked = open.filter((c) => bookedClassIds.some((id) => sameId(id, c.id)));
  const only = open.length === 1 ? open[0] : booked.length === 1 ? booked[0] : null;
  if (only) {
    return {
      kind: "send",
      request: memberRequest(memberCode, branchId, only.id),
      detail: classLabel(only),
    };
  }
  return {
    kind: "choose",
    question: "More than one class session is open. Which class is this member attending?",
    options: (booked.length > 1 ? booked : open).map((c) => ({
      id: c.id,
      label: classLabel(c),
      request: memberRequest(memberCode, branchId, c.id),
    })),
  };
}

const participantLabel = (p: PtSessionParticipant) =>
  p.fullName || p.memberName || p.memberCode || p.memberId;

/**
 * A PT code. The API accepts a second check-in and overwrites the first one's
 * time, so "already checked in" has to be caught here.
 */
export function resolvePt(
  session: PtSession,
  participants: PtSessionParticipant[],
  memberId: string | undefined,
  branchId: string
): Resolution {
  if (session.isCancelled) return refuse("This PT session was cancelled.");
  if (session.isCompleted) return refuse("This PT session is already completed.");
  if (!sameId(session.branchId, branchId)) {
    return refuse(`Wrong branch: this PT session is at ${session.branchName || "another branch"}.`);
  }

  const request = (p: PtSessionParticipant): ScanRequest => ({
    mode: "pt",
    fields: { scanValue: p.memberId, ptSessionId: session.id },
  });

  if (memberId) {
    const member = participants.find((p) => sameId(p.memberId, memberId));
    if (!member) return refuse("This member is not registered for the PT session.");
    if (member.isAttended) return refuse(`${participantLabel(member)} is already checked in.`);
    return { kind: "send", request: request(member), detail: participantLabel(member) };
  }

  const waiting = participants.filter((p) => !p.isAttended);
  if (waiting.length === 1) {
    return { kind: "send", request: request(waiting[0]), detail: participantLabel(waiting[0]) };
  }
  if (waiting.length > 1) {
    return {
      kind: "choose",
      question: "This PT session has several participants. Who is checking in?",
      options: waiting.map((p) => ({
        id: p.memberId,
        label: participantLabel(p),
        request: request(p),
      })),
    };
  }
  return refuse(
    participants.length > 0
      ? "Everyone in this PT session is already checked in."
      : "This PT session has no participants."
  );
}

/** Why the API could not accept this request, or null when it can be sent. */
export function scanRequestProblem({ mode, fields }: ScanRequest): string | null {
  const value = fields.scanValue.trim();
  if (mode === "pt") {
    if (!isGuid(fields.ptSessionId)) return "The PT session ID is not valid.";
    return isGuid(value) ? null : "The member ID is not valid.";
  }
  if (mode === "coach" && !isGuid(value)) return "The coach ID is not valid.";
  if (mode === "member" && !value) return "Member code is required.";
  if (mode === "member" && !fields.branchId) return "Select a branch before checking members in.";
  return isGuid(fields.classScheduleId) ? null : "The class schedule ID is not valid.";
}

import {
  getClassSchedule,
  listClassSchedulesOn,
  listMemberUpcomingBookings,
} from "@/lib/api/classes";
import { searchMembers } from "@/lib/api/members";
import { getPtSession, listPtParticipants } from "@/lib/api/pt-sessions";
import { timeNowInJakarta, todayInJakarta } from "@/lib/format";
import type { CheckInIntent } from "./parse-scan";
import {
  isGuid,
  openSessions,
  resolveCoach,
  resolveCoachClass,
  resolveMember,
  resolvePt,
  sameId,
  type Resolution,
} from "./resolve-scan";

const refuse = (message: string): Resolution => ({ kind: "refuse", message });

/** Classes this member still has a booking for; none when the code is unknown. */
async function bookedClassIds(memberCode: string): Promise<string[]> {
  const matches = await searchMembers(memberCode);
  const member = matches.find((m) => sameId(m.memberCode, memberCode));
  if (!member) return [];
  return (await listMemberUpcomingBookings(member.id)).map((b) => b.classScheduleId);
}

/**
 * Works out the one request a code stands for, asking the API for whatever the
 * code itself does not say. Both scanners and the manual form go through here.
 *
 * Reads only. Throws when a lookup fails, in which case nothing was recorded.
 */
export async function resolveCheckIn(
  intent: CheckInIntent,
  branchId: string
): Promise<Resolution> {
  if (!branchId) return refuse("Select this desk's branch first.");

  if (intent.type === "coach") {
    if (!isGuid(intent.coachId)) return refuse("The coach ID in this code is not valid.");
    if (!intent.classScheduleId) {
      const today = await listClassSchedulesOn(todayInJakarta());
      return resolveCoach(intent.coachId, branchId, today, timeNowInJakarta());
    }
    if (!isGuid(intent.classScheduleId)) return refuse("The class in this code is not valid.");
    const cls = await getClassSchedule(intent.classScheduleId);
    return resolveCoachClass(intent.coachId, branchId, cls, todayInJakarta());
  }

  if (intent.type === "pt") {
    if (!isGuid(intent.ptSessionId)) return refuse("The PT session in this code is not valid.");
    const [session, participants] = await Promise.all([
      getPtSession(intent.ptSessionId),
      listPtParticipants(intent.ptSessionId),
    ]);
    return resolvePt(session, participants, intent.memberId, branchId);
  }

  if (intent.branchId && !sameId(intent.branchId, branchId)) {
    return refuse("Wrong branch: this member's code is for a class at another branch.");
  }
  if (intent.classScheduleId) {
    return {
      kind: "send",
      request: {
        mode: "member",
        fields: {
          scanValue: intent.memberCode,
          branchId,
          classScheduleId: intent.classScheduleId,
        },
      },
    };
  }
  const today = await listClassSchedulesOn(todayInJakarta());
  const open = openSessions(branchId, today, timeNowInJakarta());
  const booked = open.length > 1 ? await bookedClassIds(intent.memberCode) : [];
  return resolveMember(intent.memberCode, branchId, open, booked);
}

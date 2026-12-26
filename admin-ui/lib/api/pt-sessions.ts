import type { PtSession, PtSessionParticipant } from "@/components/admin/pt/pt-types";
import { apiGet, apiPost } from "./http";

/** PT sessions (`PTSessionsController`, `/api/v1/pt-sessions`). */
const BASE = "/api/v1/pt-sessions";

/**
 * Marks a session as done and takes the package sessions it costs: one from the
 * package owner for a group, one from each checked-in participant otherwise.
 */
export const completePtSession = (id: string) =>
  apiPost<{ message?: string }>(`${BASE}/${id}/complete`, undefined, {
    errorMessage: "Failed to complete the PT session",
  });

export const getPtSession = (id: string) =>
  apiGet<PtSession>(`${BASE}/${id}`, { errorMessage: "Failed to load the PT session" });

export const listPtParticipants = (id: string) =>
  apiGet<PtSessionParticipant[]>(`${BASE}/${id}/participants`, {
    errorMessage: "Failed to load the PT session's participants",
  });

/** Sessions the member has completed. */
export const listMemberPtHistory = (memberId: string) =>
  apiGet<PtSession[]>(`${BASE}/member/${memberId}/history`, {
    errorMessage: "Failed to load the PT session history",
  });

export const listCoachPtSessions = (coachId: string) =>
  apiGet<PtSession[]>(`${BASE}/coach/${coachId}`, {
    errorMessage: "Failed to load the coach's PT sessions",
  });

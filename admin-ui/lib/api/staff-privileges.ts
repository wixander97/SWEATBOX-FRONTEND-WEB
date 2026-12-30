import { apiGet, apiPost, apiPut } from "./http";

/**
 * Special drop-in prices for Staff and Coach users (`/api/v1/staff-privileges`).
 * Super Admin and Admin only.
 */

const BASE = "/api/v1/staff-privileges";

export type PrivilegeRole = "Staff" | "Coach";
export type PrivilegePricing = "FixedPrice" | "Percentage" | "Free";
export type PrivilegeProducts = "All" | "SingleVisit" | "DayPass";
export type PrivilegeStatus =
  | "Active"
  | "Inactive"
  | "Expired"
  | "UsedUp"
  | "NotEmployed"
  | "Revoked";

export type StaffPrivilege = {
  id: string;
  userId: string;
  userName: string;
  userEmail: string;
  role: PrivilegeRole;
  /** The customer account this person books with. */
  memberId: string;
  memberName: string;
  memberCode: string;
  memberEmail: string;
  pricing: PrivilegePricing;
  /** Rupiah for a fixed price, percent for a percentage. */
  value: number;
  products: PrivilegeProducts;
  /** Null = every branch. */
  branchId?: string | null;
  branchName?: string | null;
  /** Null = unlimited. */
  usageLimit?: number | null;
  usedCount: number;
  expiresAt?: string | null;
  note: string;
  status: PrivilegeStatus;
  isActive: boolean;
  createdAt: string;
};

export type PrivilegeCandidate = {
  userId: string;
  fullName: string;
  email: string;
  role: PrivilegeRole;
  /** Set once an earlier privilege linked a customer account. */
  memberId?: string | null;
  memberName?: string | null;
  memberCode?: string | null;
};

export type PrivilegeRedemption = {
  id: string;
  privilegeId: string;
  userName: string;
  role: PrivilegeRole;
  memberName: string;
  memberCode: string;
  invoiceNo: string;
  product: "SingleVisit" | "DayPass";
  branchName?: string | null;
  normalPrice: number;
  discount: number;
  finalPrice: number;
  status: "Used" | "Reserved" | "Released";
  createdAt: string;
  usedAt?: string | null;
};

export type PrivilegeChange = {
  changedAt: string;
  changedByName: string;
  oldValue?: string | null;
  newValue: string;
  reason: string;
};

export type PrivilegeTermsRequest = {
  pricing: PrivilegePricing;
  value: number;
  products: PrivilegeProducts;
  branchId: string | null;
  usageLimit: number | null;
  expiresAt: string | null;
  note: string;
};

export type CreatePrivilegeRequest = PrivilegeTermsRequest & {
  userId: string;
  memberId: string;
  isActive: boolean;
};

const path = (id: string, action = "") => `${BASE}/${encodeURIComponent(id)}${action}`;

export async function listPrivileges(): Promise<StaffPrivilege[]> {
  return (
    (await apiGet<StaffPrivilege[]>(BASE, { errorMessage: "Failed to load privileges" })) ?? []
  );
}

export async function listPrivilegeCandidates(): Promise<PrivilegeCandidate[]> {
  return (
    (await apiGet<PrivilegeCandidate[]>(`${BASE}/candidates`, {
      errorMessage: "Failed to load staff and coaches",
    })) ?? []
  );
}

export async function listPrivilegeRedemptions(
  privilegeId?: string
): Promise<PrivilegeRedemption[]> {
  const query = privilegeId ? `?${new URLSearchParams({ privilegeId })}` : "";
  return (
    (await apiGet<PrivilegeRedemption[]>(`${BASE}/redemptions${query}`, {
      errorMessage: "Failed to load the redemption history",
    })) ?? []
  );
}

export async function listPrivilegeChanges(id: string): Promise<PrivilegeChange[]> {
  return (
    (await apiGet<PrivilegeChange[]>(path(id, "/changes"), {
      errorMessage: "Failed to load the change log",
    })) ?? []
  );
}

export function createPrivilege(body: CreatePrivilegeRequest): Promise<StaffPrivilege> {
  return apiPost<StaffPrivilege>(BASE, body, { errorMessage: "Failed to create the privilege" });
}

export function updatePrivilege(id: string, body: PrivilegeTermsRequest): Promise<StaffPrivilege> {
  return apiPut<StaffPrivilege>(path(id), body, { errorMessage: "Failed to save the privilege" });
}

export function setPrivilegeActive(id: string, active: boolean): Promise<StaffPrivilege> {
  return apiPost<StaffPrivilege>(path(id, active ? "/activate" : "/deactivate"), undefined, {
    errorMessage: "Failed to change the privilege",
  });
}

export function revokePrivilege(id: string, reason: string): Promise<StaffPrivilege> {
  return apiPost<StaffPrivilege>(
    path(id, "/revoke"),
    { reason },
    { errorMessage: "Failed to revoke the privilege" }
  );
}

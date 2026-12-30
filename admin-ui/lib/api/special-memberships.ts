import { apiDelete, apiGet, apiPost } from "./http";

/**
 * Founder and Shareholder memberships (`/api/v1/special-memberships`).
 *
 * Everything here is Super Admin only except the voucher quote, which the front
 * desk also uses at checkout.
 */

const BASE = "/api/v1/special-memberships";

export type Founder = {
  memberId: string;
  memberName: string;
  memberCode?: string | null;
  email?: string | null;
  branchId?: string | null;
  branchName?: string | null;
  since?: string | null;
};

export type Shareholder = {
  memberId: string;
  memberName: string;
  memberCode?: string | null;
  email?: string | null;
  note?: string | null;
  grantedAt?: string | null;
  membershipActive: boolean;
  /** Null = no Shareholder membership bought yet. */
  membershipExpiry?: string | null;
};

export type ShareholderVoucherStatus = "Issued" | "Reserved" | "Used" | "Expired" | "Cancelled";

export type ShareholderVoucher = {
  id: string;
  memberId: string;
  memberName: string;
  memberCode?: string | null;
  code: string;
  amount: number;
  minimumTransaction: number;
  /** Null = every branch. */
  branchId?: string | null;
  description?: string | null;
  status: ShareholderVoucherStatus;
  expiresAt?: string | null;
  usedAt?: string | null;
  /** Invoice number of the payment that used it. */
  usedReference?: string | null;
  createdAt: string;
};

export async function listFounders(): Promise<Founder[]> {
  return (await apiGet<Founder[]>(`${BASE}/founders`, { errorMessage: "Failed to load founders" })) ?? [];
}

export function assignFounder(body: { memberId: string; branchId?: string }): Promise<unknown> {
  return apiPost(`${BASE}/founders`, body, { errorMessage: "Failed to assign the membership" });
}

export function revokeFounder(memberId: string, reason: string): Promise<unknown> {
  const query = new URLSearchParams({ reason });
  return apiDelete(`${BASE}/founders/${encodeURIComponent(memberId)}?${query}`, {
    errorMessage: "Failed to revoke the membership",
  });
}

export async function listShareholders(): Promise<Shareholder[]> {
  return (
    (await apiGet<Shareholder[]>(`${BASE}/shareholders`, {
      errorMessage: "Failed to load shareholders",
    })) ?? []
  );
}

export function addShareholder(body: { memberId: string; note?: string }): Promise<unknown> {
  return apiPost(`${BASE}/shareholders`, body, { errorMessage: "Failed to add the shareholder" });
}

export function removeShareholder(memberId: string): Promise<unknown> {
  return apiDelete(`${BASE}/shareholders/${encodeURIComponent(memberId)}`, {
    errorMessage: "Failed to remove the shareholder",
  });
}

export async function listShareholderVouchers(memberId?: string): Promise<ShareholderVoucher[]> {
  const query = memberId ? `?${new URLSearchParams({ memberId })}` : "";
  return (
    (await apiGet<ShareholderVoucher[]>(`${BASE}/vouchers${query}`, {
      errorMessage: "Failed to load vouchers",
    })) ?? []
  );
}

export type CreateShareholderVoucherRequest = {
  memberId: string;
  amount: number;
  minimumTransaction?: number;
  branchId?: string;
  expiresAt?: string;
  description?: string;
};

export function createShareholderVoucher(
  body: CreateShareholderVoucherRequest
): Promise<ShareholderVoucher> {
  return apiPost<ShareholderVoucher>(`${BASE}/vouchers`, body, {
    errorMessage: "Failed to create the voucher",
  });
}

export function cancelShareholderVoucher(id: string): Promise<unknown> {
  return apiPost(`${BASE}/vouchers/${encodeURIComponent(id)}/cancel`, undefined, {
    errorMessage: "Failed to cancel the voucher",
  });
}

export type VoucherQuote = {
  valid: boolean;
  message?: string | null;
  amount: number;
  discount: number;
  finalAmount: number;
};

/** Always answers 200; a refused code is `valid: false` with a message. */
export function quoteShareholderVoucher(body: {
  code: string;
  membershipPlanId: string;
  memberId: string;
}): Promise<VoucherQuote> {
  return apiPost<VoucherQuote>(`${BASE}/vouchers/quote`, body, {
    errorMessage: "Failed to check the voucher",
  });
}

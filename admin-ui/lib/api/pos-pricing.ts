import type { DropInProduct } from "./drop-in";
import { apiGet, type RequestOptions } from "./http";
import type { ShareholderVoucherStatus } from "./special-memberships";
import type { PrivilegePricing, PrivilegeProducts, PrivilegeRole } from "./staff-privileges";

/**
 * A customer's special prices and vouchers at one branch
 * (`GET /api/v1/pos/customers/{memberId}/pricing`).
 *
 * The backend decides every price and every refusal, with the same rules the
 * payment is created with; the till only shows the answer.
 */

export type PosCustomerCategory = "Shareholder" | "Staff" | "Coach" | "Regular Customer";

export type PosPrivilege = {
  id: string;
  role: PrivilegeRole;
  employeeName: string;
  pricing: PrivilegePricing;
  value: number;
  products: PrivilegeProducts;
  usageLimit?: number | null;
  usedCount: number;
  expiresAt?: string | null;
  usable: boolean;
  /** Why it cannot be used; empty when it can. */
  message: string;
};

export type PosVoucher = {
  id: string;
  code: string;
  description: string;
  amount: number;
  expiresAt?: string | null;
  status: ShareholderVoucherStatus;
  usable: boolean;
  /** Why it cannot be used, or what it takes off. */
  message: string;
};

export type PosCustomerPricing = {
  memberId: string;
  branchId: string;
  categories: PosCustomerCategory[];
  isFounder: boolean;
  dropInPrices: DropInProduct[];
  /** Null when the customer may not buy it, or it is not sold here. */
  shareholderPlan?: { id: string; name: string; price: number } | null;
  privileges: PosPrivilege[];
  vouchers: PosVoucher[];
};

export function getPosCustomerPricing(
  memberId: string,
  branchId: string,
  options?: RequestOptions
): Promise<PosCustomerPricing> {
  return apiGet<PosCustomerPricing>(
    `/api/v1/pos/customers/${encodeURIComponent(memberId)}/pricing?${new URLSearchParams({ branchId })}`,
    { errorMessage: "Failed to load special prices", ...options }
  );
}

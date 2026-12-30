import type {
  PrivilegePricing,
  PrivilegeProducts,
  PrivilegeStatus,
  PrivilegeTermsRequest,
  StaffPrivilege,
} from "./api/staff-privileges";

/** Labels and form rules for Staff and Coach privilege prices. */

export const PRICING_LABEL: Record<PrivilegePricing, string> = {
  Free: "Free booking (100% off)",
  Percentage: "Percentage discount",
  FixedPrice: "Fixed special price",
};

export const PRODUCTS_LABEL: Record<PrivilegeProducts, string> = {
  All: "Single Visit and One Day Pass",
  SingleVisit: "Single Visit",
  DayPass: "One Day Pass",
};

export const STATUS_LABEL: Record<PrivilegeStatus, string> = {
  Active: "Active",
  Inactive: "Inactive",
  Expired: "Expired",
  UsedUp: "Used up",
  NotEmployed: "Not employed",
  Revoked: "Revoked",
};

export function privilegePriceLabel(
  privilege: Pick<StaffPrivilege, "pricing" | "value">,
  rupiah: (amount: number) => string
): string {
  if (privilege.pricing === "Free") return "Free";
  return privilege.pricing === "Percentage" ? `${privilege.value}% off` : rupiah(privilege.value);
}

export function privilegeUsageLabel(
  privilege: Pick<StaffPrivilege, "usedCount" | "usageLimit">
): string {
  return privilege.usageLimit == null
    ? `${privilege.usedCount} · no limit`
    : `${privilege.usedCount} of ${privilege.usageLimit}`;
}

export type PrivilegeForm = {
  pricing: PrivilegePricing;
  /** Digits as typed; may hold thousands separators for a price. */
  value: string;
  products: PrivilegeProducts;
  branchId: string;
  usageLimit: string;
  /** Last day it can be used, Jakarta `yyyy-MM-dd`. */
  expires: string;
  note: string;
};

/** `expires` is the saved expiry as a Jakarta date. */
export function privilegeForm(privilege?: StaffPrivilege, expires = ""): PrivilegeForm {
  if (!privilege) {
    return {
      pricing: "Percentage",
      value: "",
      products: "All",
      branchId: "",
      usageLimit: "",
      expires: "",
      note: "",
    };
  }
  return {
    pricing: privilege.pricing,
    value:
      privilege.pricing === "Free"
        ? ""
        : privilege.pricing === "FixedPrice"
          ? privilege.value.toLocaleString("id-ID")
          : String(privilege.value),
    products: privilege.products,
    branchId: privilege.branchId ?? "",
    usageLimit: privilege.usageLimit == null ? "" : String(privilege.usageLimit),
    expires,
    note: privilege.note ?? "",
  };
}

/**
 * The request a form makes, or what is wrong with it. The API checks all of
 * this again; `originalExpires` lets an already past date stay as it is.
 * `dayEnd` turns the last day into the instant it ends.
 */
export function privilegeTerms(
  form: PrivilegeForm,
  today: string,
  dayEnd: (day: string) => string | null,
  originalExpires = ""
): { terms: PrivilegeTermsRequest } | { error: string } {
  let value = 0;
  if (form.pricing === "Percentage") {
    value = Number(form.value.replace(",", "."));
    if (!form.value.trim() || !(value > 0 && value <= 100)) {
      return { error: "The discount must be more than 0% and at most 100%." };
    }
  } else if (form.pricing === "FixedPrice") {
    value = Number(form.value.replace(/\D/g, ""));
    if (!value) {
      return { error: "Enter a special price above Rp 0, or choose a free booking." };
    }
  }

  const limit = form.usageLimit.trim();
  if (limit && !/^[1-9]\d{0,5}$/.test(limit)) {
    return { error: "The usage limit must be a whole number of at least 1." };
  }
  if (form.expires && form.expires !== originalExpires && form.expires < today) {
    return { error: "The last day cannot be in the past." };
  }

  return {
    terms: {
      pricing: form.pricing,
      value,
      products: form.products,
      branchId: form.branchId || null,
      usageLimit: limit ? Number(limit) : null,
      expiresAt: form.expires ? dayEnd(form.expires) : null,
      note: form.note.trim(),
    },
  };
}

import { todayInJakarta } from "@/lib/format";
import { jakartaDate } from "@/lib/jakarta-time";
import {
  formatClassCredits,
  isFounderType,
  membershipExpiryLabel,
  type ExpirySource,
} from "@/lib/membership-display";

export {
  UNLIMITED_CLASSES_LABEL,
  formatClassCredits,
  hasUnlimitedClasses,
} from "@/lib/membership-display";

/** A membership held at another club, alongside the Home Club one. */
export type BranchMembership = {
  id: string;
  branchId: string;
  branchName?: string | null;
  membershipPlanName?: string | null;
  membershipStatus?: string | null;
  isActive?: boolean;
  isUnlimitedClasses?: boolean;
  remainingCredits?: number;
  startDate?: string | null;
  /** Null = never expires. */
  expiryDate?: string | null;
  membershipType?: string | null;
  weeklyBookingLimit?: number | null;
  weeklyBookingsRemaining?: number | null;
};

/** `06 Oct 2027`, "Never expires", or "-" for someone without a membership. */
export function expiryLabel(source: ExpirySource | null | undefined): string {
  return membershipExpiryLabel(source, jakartaDate);
}

/** "PIK2: 10 Class (5 credits)" — one line per membership at another club. */
export function branchMembershipLabel(m: BranchMembership): string {
  return `${m.branchName || "Other club"}: ${m.membershipPlanName || "Membership"} (${
    m.isUnlimitedClasses || m.weeklyBookingLimit != null
      ? formatClassCredits(m)
      : `${m.remainingCredits ?? 0} credits`
  })`;
}

export type ApiMember = {
  id: string;
  /** Login account this member belongs to. Null for unlinked legacy records. */
  userId?: string | null;
  memberCode?: string | null;
  fullName?: string | null;
  email?: string | null;
  phoneNumber?: string | null;
  gender?: string | null;
  dateOfBirth?: string | null;
  emergencyContactName?: string | null;
  emergencyContactPhone?: string | null;
  emergencyContactRelation?: string | null;
  injuryAllergies?: string | null;
  membershipPlanId?: string | null;
  membershipPlanName?: string | null;
  membershipStatus?: string | null;
  paymentStatus?: string | null;
  remainingCredits?: number;
  /**
   * The member is on a plan that grants unlimited classes, so `remainingCredits`
   * is not a quota and must not be shown as one. Strictly the backend's flag —
   * never inferred from `remainingCredits === 0`.
   */
  isUnlimitedClasses?: boolean;
  membershipType?: string | null;
  /**
   * Classes a Limited membership may book per week. When set it wins over
   * `isUnlimitedClasses`. Used/remaining are for this week and null in lists.
   */
  weeklyBookingLimit?: number | null;
  weeklyBookingsUsed?: number | null;
  weeklyBookingsRemaining?: number | null;
  /** By-id responses only: may buy the Shareholder plan. */
  isShareholderEligible?: boolean;
  remainingPtSessions?: number;
  remainingDropInVisits?: number;
  joinDate?: string | null;
  expiryDate?: string | null;
  freezeStartDate?: string | null;
  freezeEndDate?: string | null;
  homeClubBranchId?: string | null;
  homeClubBranchName?: string | null;
  /** Running memberships at other clubs. Absent on an older API. */
  branchMemberships?: BranchMembership[] | null;
  membershipSource?: string | null;
  address?: string | null;
  city?: string | null;
  heightCm?: number;
  weightKg?: number;
  profileImageUrl?: string | null;
  notes?: string | null;
  isWaiverSigned?: boolean;
  isPtMember?: boolean;
  isExpired?: boolean;
  isActive?: boolean;
};

/**
 * "How did you hear about us?" — stored in the existing `membershipSource`
 * field. Static by design: there is no master-data endpoint for these, so the
 * list lives in the front end until there is one.
 */
export const MEMBERSHIP_SOURCE_OPTIONS = [
  "Instagram",
  "Friend/Referral",
  "Walk-in",
  "Others",
] as const;

export type Branch = {
  id: string;
  branchName: string;
  isActive: boolean;
};

export type MembershipPlan = {
  id: string;
  planName: string;
  description?: string | null;
  price?: number;
  credits: number;
  validityDays: number;
  isActive: boolean;
  /** Plans marked unlimited grant classes without spending credits. */
  isUnlimitedClasses?: boolean;
  membershipType?: string | null;
  weeklyBookingLimit?: number | null;
};

export type MemberFormState = {
  // Basic Info
  fullName: string;
  phoneNumber: string;
  // Personal
  gender: string;
  dateOfBirth: string;
  heightCm: string;
  weightKg: string;
  injuryAllergies: string;
  address: string;
  city: string;
  // Emergency
  emergencyContactName: string;
  emergencyContactPhone: string;
  emergencyContactRelation: string;
  // Membership
  membershipSource: string;
  remainingCredits: string;
  /** Display-only: mirrors the member's / selected plan's allowance. */
  isUnlimitedClasses: boolean;
  weeklyBookingLimit: number | null;
  weeklyBookingsRemaining: number | null;
  /** Display-only: "Founder" fixes the expiry to "never". */
  membershipType: string;
  remainingPtSessions: string;
  expiryDate: string;
  homeClubBranchId: string;
  membershipPlanId: string;
  membershipStatus: string;
  paymentStatus: string;
  // Freeze
  freezeStartDate: string;
  freezeEndDate: string;
  // Account Status
  profileImageUrl: string;
  notes: string;
  isWaiverSigned: boolean;
  isPtMember: boolean;
  isActive: boolean;
};

export type PagedResponse<T> = {
  items?: T[];
  data?: T[];
  page?: number;
  pageNumber?: number;
  currentPage?: number;
  pageSize?: number;
  totalCount?: number;
  totalItems?: number;
  total?: number;
  totalPages?: number;
  pageCount?: number;
  message?: string;
};

export function emptyMemberForm(): MemberFormState {
  return {
    fullName: "",
    phoneNumber: "",
    // Personal
    gender: "",
    dateOfBirth: "",
    heightCm: "",
    weightKg: "",
    injuryAllergies: "",
    address: "",
    city: "",
    // Emergency
    emergencyContactName: "",
    emergencyContactPhone: "",
    emergencyContactRelation: "",
    // Membership
    membershipSource: "",
    remainingCredits: "0",
    isUnlimitedClasses: false,
    weeklyBookingLimit: null,
    weeklyBookingsRemaining: null,
    membershipType: "",
    remainingPtSessions: "0",
    expiryDate: "",
    homeClubBranchId: "",
    membershipPlanId: "",
    membershipStatus: "",
    paymentStatus: "",
    // Freeze
    freezeStartDate: "",
    freezeEndDate: "",
    // Account Status
    profileImageUrl: "",
    notes: "",
    isWaiverSigned: false,
    isPtMember: false,
    isActive: true,
  };
}

export function parseDate(isoString: string | null | undefined): string {
  if (!isoString) return "";
  // Ensure UTC parsing for datetime strings without explicit timezone
  const hasTime = /T\d{2}:\d{2}/.test(isoString);
  const hasTz = /Z$|[+-]\d{2}:?\d{2}$/.test(isoString);
  const normalized = hasTime && !hasTz ? isoString + "Z" : isoString;
  const d = new Date(normalized);
  if (isNaN(d.getTime())) return "";
  return d.toISOString().slice(0, 10);
}

/** Convert an ISO datetime string into the `YYYY-MM-DDTHH:mm` value a datetime-local input expects (UTC). */
export function parseDateTime(isoString: string | null | undefined): string {
  if (!isoString) return "";
  const hasTime = /T\d{2}:\d{2}/.test(isoString);
  const hasTz = /Z$|[+-]\d{2}:?\d{2}$/.test(isoString);
  const normalized = hasTime && !hasTz ? isoString + "Z" : isoString;
  const d = new Date(normalized);
  if (isNaN(d.getTime())) return "";
  // datetime-local value format: YYYY-MM-DDTHH:mm (no seconds, no timezone suffix)
  return d.toISOString().slice(0, 16);
}

export function memberToForm(m: ApiMember): MemberFormState {
  return {
    fullName: m.fullName ?? "",
    phoneNumber: m.phoneNumber ?? "",
    // Personal
    gender: m.gender ?? "",
    dateOfBirth: parseDate(m.dateOfBirth),
    heightCm: String(m.heightCm ?? ""),
    weightKg: String(m.weightKg ?? ""),
    injuryAllergies: m.injuryAllergies ?? "",
    address: m.address ?? "",
    city: m.city ?? "",
    // Emergency
    emergencyContactName: m.emergencyContactName ?? "",
    emergencyContactPhone: m.emergencyContactPhone ?? "",
    emergencyContactRelation: m.emergencyContactRelation ?? "",
    // Membership
    membershipSource: m.membershipSource ?? "",
    remainingCredits: String(m.remainingCredits ?? 0),
    isUnlimitedClasses: m.isUnlimitedClasses === true,
    weeklyBookingLimit: m.weeklyBookingLimit ?? null,
    weeklyBookingsRemaining: m.weeklyBookingsRemaining ?? null,
    membershipType: m.membershipType ?? "",
    remainingPtSessions: String(m.remainingPtSessions ?? 0),
    expiryDate: parseDate(m.expiryDate),
    homeClubBranchId: m.homeClubBranchId ?? "",
    membershipPlanId: m.membershipPlanId ?? "",
    membershipStatus: m.membershipStatus ?? "",
    paymentStatus: m.paymentStatus ?? "",
    // Freeze
    freezeStartDate: parseDateTime(m.freezeStartDate),
    freezeEndDate: parseDateTime(m.freezeEndDate),
    // Account Status
    profileImageUrl: m.profileImageUrl ?? "",
    notes: m.notes ?? "",
    isWaiverSigned: m.isWaiverSigned ?? false,
    isPtMember: m.isPtMember ?? false,
    isActive: m.isActive ?? true,
  };
}

export function statusStyle(status: string) {
  let s = "bg-gray-500/10 text-muted";
  if (status === "Active") {
    s = "bg-green-500/10 text-success border border-green-500/20";
  }
  if (status === "Expiring Soon") {
    s =
      "bg-yellow-500/10 text-warning border border-yellow-500/50 animate-pulse";
  }
  if (status === "Expired") {
    s = "bg-red-500/10 text-danger";
  }
  return s;
}

export function dateToIso(dateStr: string): string | null {
  if (!dateStr) return null;
  // If it's YYYY-MM-DD from date input, convert to full ISO format with time
  if (/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
    const d = new Date(dateStr + "T00:00:00.000Z");
    return d.toISOString();
  }
  // If it's already ISO string, return as is
  const d = new Date(dateStr);
  if (isNaN(d.getTime())) return null;
  return d.toISOString();
}

export function parseIntSafe(val: string): number {
  const n = Number.parseInt(val, 10);
  return Number.isNaN(n) ? 0 : n;
}

/** Height and weight are decimals in the API. */
export function parseDecimalSafe(val: string): number {
  const n = Number.parseFloat(val);
  return Number.isNaN(n) ? 0 : n;
}

/** Convert a datetime-local value (`YYYY-MM-DDTHH:mm`) into an ISO string, or `null` when empty/invalid. */
export function dateTimeToIso(value: string): string | null {
  if (!value) return null;
  const d = new Date(value + ":00.000Z");
  if (isNaN(d.getTime())) return null;
  return d.toISOString();
}

/** Expiry date input value for a newly chosen plan; blank = never expires. */
export function expiryForPlan(plan: MembershipPlan): string {
  return isFounderType(plan.membershipType) ? "" : calculateExpiryDate(plan.validityDays);
}

function calculateExpiryDate(validityDays: number): string {
  // From the Jakarta day: the UTC date is still yesterday until 07:00 WIB.
  const date = new Date(`${todayInJakarta()}T00:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() + validityDays);
  return date.toISOString().slice(0, 10);
}

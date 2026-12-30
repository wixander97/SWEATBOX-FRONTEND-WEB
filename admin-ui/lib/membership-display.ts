/**
 * How a membership is described on screen: type, class allowance and expiry.
 *
 * One place, so every screen agrees that a missing expiry date on a membership
 * means it never expires and that a weekly limit is never shown as unlimited.
 * Free of React and the API client so it can be unit-tested directly.
 */

export const FOUNDER_TYPE = "Founder";
export const SHAREHOLDER_TYPE = "Shareholder";

export const NEVER_EXPIRES_LABEL = "Never expires";
export const UNLIMITED_CLASSES_LABEL = "Unlimited";
export const ALL_CLUBS_LABEL = "All clubs";

type HomeClub = { homeClubId?: string | null; homeClubName?: string | null };

/** The empty option of the founder home club list. */
export function keepHomeClubLabel(member: HomeClub | null, moving = false): string {
  if (moving || !member?.homeClubId) return "Select a home club";
  return `Keep current (${member.homeClubName || "home club"})`;
}

/** Why the chosen home club cannot be saved, or null when it can. */
export function homeClubChoiceProblem(
  member: HomeClub,
  branchId: string,
  moving = false
): string | null {
  if (moving) {
    if (!branchId) return "Choose the new home club.";
    return branchId === member.homeClubId ? "That is already the home club." : null;
  }
  return branchId || member.homeClubId
    ? null
    : "This member has no home club yet. Choose one.";
}

const isType = (value: string | null | undefined, type: string) =>
  (value ?? "").trim().toLowerCase() === type.toLowerCase();

export function isFounderType(value: string | null | undefined): boolean {
  return isType(value, FOUNDER_TYPE);
}

export function isShareholderType(value: string | null | undefined): boolean {
  return isType(value, SHAREHOLDER_TYPE);
}

/** "Founder" / "Shareholder" for the badge next to a plan name, else null. */
export function specialMembershipLabel(value: string | null | undefined): string | null {
  if (isFounderType(value)) return FOUNDER_TYPE;
  if (isShareholderType(value)) return SHAREHOLDER_TYPE;
  return null;
}

/** Anything carrying the backend's class-entitlement fields. */
export type ClassCreditsSource = {
  remainingCredits?: number | null;
  isUnlimitedClasses?: boolean | null;
  weeklyBookingLimit?: number | null;
  weeklyBookingsRemaining?: number | null;
};

/**
 * Whether class bookings are unlimited.
 *
 * Decided by the backend's flag, never by a zero credit balance, and never for
 * a membership with a weekly limit: a Limited plan carries the flag too,
 * because its classes cost no credits.
 */
export function hasUnlimitedClasses(
  source: Pick<ClassCreditsSource, "isUnlimitedClasses" | "weeklyBookingLimit"> | null | undefined
): boolean {
  return source?.isUnlimitedClasses === true && source.weeklyBookingLimit == null;
}

/** "3 of 5 bookings left this week" or, in lists, "5 bookings per week". */
export function weeklyLimitLabel(source: ClassCreditsSource | null | undefined): string | null {
  const limit = source?.weeklyBookingLimit;
  if (limit == null) return null;
  const left = source?.weeklyBookingsRemaining;
  return left == null ? `${limit} bookings per week` : `${left} of ${limit} bookings left this week`;
}

/** Class allowance as one string: weekly limit, "Unlimited", or the credits. */
export function formatClassCredits(
  source: ClassCreditsSource | null | undefined,
  fallback = "-"
): string {
  const weekly = weeklyLimitLabel(source);
  if (weekly) return weekly;
  if (hasUnlimitedClasses(source)) return UNLIMITED_CLASSES_LABEL;
  const credits = source?.remainingCredits;
  return credits === null || credits === undefined ? fallback : String(credits);
}

export type ExpirySource = {
  expiryDate?: string | null;
  membershipPlanId?: string | null;
  membershipPlanName?: string | null;
  membershipType?: string | null;
  membershipStatus?: string | null;
  isUnlimitedClasses?: boolean | null;
};

/**
 * The expiry to show. A membership without an expiry date never expires;
 * someone who holds no membership, or has not paid for it yet, has nothing to
 * expire.
 */
export function membershipExpiryLabel(
  source: ExpirySource | null | undefined,
  formatDate: (value: string) => string,
  noMembership = "-"
): string {
  if (source?.expiryDate) return formatDate(source.expiryDate);
  const pending = (source?.membershipStatus ?? "").toLowerCase().startsWith("pending");
  const holdsOne =
    !pending &&
    (source?.membershipPlanId ||
      source?.membershipPlanName ||
      source?.membershipType ||
      source?.isUnlimitedClasses);
  return holdsOne ? NEVER_EXPIRES_LABEL : noMembership;
}

type PlanLike = {
  membershipType?: string | null;
  isUnlimitedClasses?: boolean | null;
  credits?: number | null;
  validityDays?: number | null;
  weeklyBookingLimit?: number | null;
};

/** What a plan gives, e.g. "Unlimited classes", "Weekly booking limit", "10 credits". */
export function planAllowanceLabel(plan: PlanLike): string {
  if (plan.weeklyBookingLimit != null) return `${plan.weeklyBookingLimit} bookings per week`;
  if (plan.isUnlimitedClasses && isType(plan.membershipType, "Limited")) {
    return "Weekly booking limit";
  }
  if (plan.isUnlimitedClasses) return "Unlimited classes";
  const credits = plan.credits ?? 0;
  return `${credits} credit${credits === 1 ? "" : "s"}`;
}

/** "30 days", or "Never expires" for a Founder plan. */
export function planValidityLabel(plan: PlanLike): string {
  if (isFounderType(plan.membershipType)) return NEVER_EXPIRES_LABEL;
  const days = plan.validityDays ?? 0;
  return `${days} day${days === 1 ? "" : "s"}`;
}

/** Only a Founder plan may be free and may have no validity. */
export function planPriceProblem(membershipType: string, price: string): string | null {
  const value = Number(price);
  if (isFounderType(membershipType)) return value === 0 ? null : "A Founder plan is always free.";
  if (!price.trim() || Number.isNaN(value) || value <= 0) return "Price must be greater than 0.";
  return Number.isInteger(value) ? null : "Price must be a whole number.";
}

export function planValidityProblem(membershipType: string, days: string): string | null {
  const value = Number(days);
  if (isFounderType(membershipType)) return value === 0 ? null : "A Founder plan never expires.";
  if (!days.trim() || Number.isNaN(value) || value <= 0) {
    return "Validity days must be greater than 0.";
  }
  return Number.isInteger(value) ? null : "Validity days must be a whole number.";
}

/** The Founder fields the server forces whatever is sent. */
export const FOUNDER_PLAN_FIELDS = {
  price: 0,
  registrationFee: 0,
  credits: 0,
  validityDays: 0,
  isUnlimitedClasses: true,
  allowMultiBranchAccess: true,
  allowsClassAccess: true,
  allowsOpenGymAccess: true,
  expiresAtEndOfDay: false,
  isAvailableForSale: false,
  memberDiscountPercent: 0,
} as const;

export type EntitlementLike = {
  canBook?: boolean;
  isUnlimited?: boolean;
  creditsRequired?: number;
  remainingCredits?: number | null;
  weeklyBookingLimit?: number | null;
  weeklyBookingsRemaining?: number | null;
  entitlementType?: string;
};

/**
 * What booking one class costs this member, or null when it is not known.
 *
 * The entitlement for that class decides; the member record is only the
 * fallback while it has not loaded or on an API that does not send the fields.
 */
export function bookingCostLabel(
  entitlement: EntitlementLike | null | undefined,
  member: ClassCreditsSource | null | undefined
): string | null {
  if (entitlement?.canBook === false) return null;
  const weekly = weeklyLimitLabel(
    entitlement?.weeklyBookingLimit != null ? entitlement : entitlement ? null : member
  );
  if (weekly) return `No credits are used. ${weekly}.`;
  if (entitlement?.isUnlimited ?? hasUnlimitedClasses(member)) {
    return "Unlimited membership. No credits are used.";
  }
  if (entitlement?.creditsRequired == null) return null;
  if (entitlement.creditsRequired === 0) return "No credits are used for this booking.";
  const unit = entitlement.entitlementType === "DropIn" ? "drop-in visit" : "credit";
  const left = entitlement.remainingCredits;
  return `Uses ${entitlement.creditsRequired} ${unit}${left == null ? "" : ` (${left} available)`}.`;
}

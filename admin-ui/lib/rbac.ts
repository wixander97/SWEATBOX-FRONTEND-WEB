/**
 * What the signed-in role is allowed to do.
 *
 * This is a mirror of the `[Authorize(Roles = ...)]` attributes on the API, not
 * a second implementation of them. The backend remains the authority: every
 * table here exists only so the UI can hide a button the server would refuse
 * anyway, and a 403 that slips through is still handled where it lands.
 *
 * Keep each entry in step with the controller it names.
 */

export type Role =
  | "SuperAdmin"
  | "Admin"
  | "Staff"
  | "Coach"
  | "Member"
  | "Unknown";

export const ROLES: Role[] = [
  "SuperAdmin",
  "Admin",
  "Staff",
  "Coach",
  "Member",
];

/** Normalises the role claim, which arrives with the backend's own casing. */
export function toRole(value: string | null | undefined): Role {
  if (!value) return "Unknown";
  const match = ROLES.find(
    (role) => role.toLowerCase() === value.trim().toLowerCase()
  );
  return match ?? "Unknown";
}

export type Permission =
  /** WorkoutsController: POST/PUT/publish/schedule/unpublish/archive. */
  | "workout.write"
  /** WorkoutsController: DELETE. */
  | "workout.delete"
  /** ClassSchedulesController: POST/PUT/cancel. */
  | "class.write"
  /** ClassSchedulesController: DELETE. */
  | "class.delete"
  /** ClassSchedulesController: POST /cancel-day (gym holiday). */
  | "class.cancelDay"
  /** CoachRateTiersController: POST/PUT/DELETE. */
  | "coachRate.write"
  /** PromoBannersController: POST/PUT/DELETE. */
  | "promoBanner.write"
  /** MembershipPlansController: POST/PUT. */
  | "membershipPlan.write"
  /** MembershipPlansController: DELETE. */
  | "membershipPlan.delete"
  /** SpecialMembershipsController: founders, shareholders and their vouchers. */
  | "specialMembership.manage"
  /** StaffPrivilegesController: staff and coach drop-in prices (Management). */
  | "staffPrivilege.manage"
  /** AgreementsController: POST/PUT on documents. */
  | "agreement.write"
  /** AgreementsController: reading a member's signed copies. */
  | "agreement.readMember"
  /** MembersController: POST /members/register. */
  | "member.register"
  /** MembersController: PUT /members/{id}. */
  | "member.write"
  /** MembersController: DELETE /members/{id}. */
  | "member.delete"
  /** PaymentsController: the payment ledger (GET /payments, /paid, /pending, /failed). */
  | "payment.read"
  /** PaymentsController: creating a sale. */
  | "payment.write"
  /** SystemSettingsController: PUT/POST (any authenticated caller). */
  | "settings.write"
  /** DropInProductsController: PUT /drop-in/catalogue (Management). */
  | "dropIn.write"
  /** LoyaltyController: settings, accounts, ledger, vouchers (FrontDesk). */
  | "loyalty.read"
  /** LoyaltyController: settings/rewards writes and point adjustments (Management). */
  | "loyalty.write"
  /** StaffLeavesController: own balance, requests and history (FrontDesk). */
  | "leave.apply"
  /** StaffLeavesController: decisions, calendar, balances, reports, rules (Management). */
  | "leave.manage"
  /**
   * StaffAttendancesController: own clock in/out and history. The staff record
   * is resolved through the leave API, which is FrontDesk; coaches have none.
   */
  | "attendance.self"
  /** StaffAttendancesController: everyone's records, stats, clocking for others. */
  | "attendance.report"
  /** StaffAttendancesController: DELETE. */
  | "attendance.delete"
  /** ClassBookingsController: PATCH /{id}/cancel (FrontDesk). */
  | "booking.cancel"
  /** Finishing a class or PT session (Operations). */
  | "session.finish"
  /** UsersController: PUT /{id}/reset-password. */
  | "user.resetPassword"
  /**
   * PaymentsController: GET /payments/summary, payment method admin;
   * CoachesController: GET /coaches/{id}/payroll-summary.
   */
  | "finance.read"
  /**
   * The Data & Finance area of the portal: Membership Plans, Payments &
   * Invoices, Payments, Payment Method, Coaches Payroll and History.
   */
  | "dataFinance.view";

/**
 * Roles permitted per action, copied from the controller attributes.
 *
 * Membership plans are SuperAdmin-only on both create and update — the
 * controller says so explicitly, and an Admin posting one is refused.
 */
const ALLOWED: Record<Permission, Role[]> = {
  "workout.write": ["SuperAdmin", "Admin", "Coach"],
  "workout.delete": ["SuperAdmin", "Admin"],
  "class.write": ["SuperAdmin", "Admin", "Staff"],
  "class.delete": ["SuperAdmin", "Admin"],
  "class.cancelDay": ["SuperAdmin", "Admin"],
  "coachRate.write": ["SuperAdmin"],
  "promoBanner.write": ["SuperAdmin", "Admin"],
  "membershipPlan.write": ["SuperAdmin"],
  "membershipPlan.delete": ["SuperAdmin"],
  "specialMembership.manage": ["SuperAdmin"],
  "staffPrivilege.manage": ["SuperAdmin", "Admin"],
  "agreement.write": ["SuperAdmin"],
  "agreement.readMember": ["SuperAdmin", "Admin", "Staff"],
  "member.register": ["SuperAdmin", "Admin", "Staff"],
  "member.write": ["SuperAdmin", "Admin", "Staff"],
  "member.delete": ["SuperAdmin", "Admin"],
  // Data & Finance is not an Admin area. Staff keeps the ledger access it
  // already had for reprinting invoices at the desk.
  "payment.read": ["SuperAdmin", "Staff"],
  "payment.write": ["SuperAdmin", "Admin", "Staff"],
  "settings.write": ["SuperAdmin", "Admin"],
  "dropIn.write": ["SuperAdmin", "Admin"],
  "loyalty.read": ["SuperAdmin", "Admin", "Staff"],
  "loyalty.write": ["SuperAdmin", "Admin"],
  "leave.apply": ["SuperAdmin", "Admin", "Staff"],
  "leave.manage": ["SuperAdmin", "Admin"],
  "attendance.self": ["SuperAdmin", "Admin", "Staff"],
  "attendance.report": ["SuperAdmin", "Admin"],
  "attendance.delete": ["SuperAdmin"],
  "booking.cancel": ["SuperAdmin", "Admin", "Staff"],
  "session.finish": ["SuperAdmin", "Admin", "Staff", "Coach"],
  "user.resetPassword": ["SuperAdmin"],
  "finance.read": ["SuperAdmin"],
  // Every role that could open the section before, minus Admin. Pages inside
  // still apply their own narrower permission on top of this.
  "dataFinance.view": ["SuperAdmin", "Staff", "Coach", "Member"],
};

export function roleCan(role: Role, permission: Permission): boolean {
  return ALLOWED[permission].includes(role);
}

/** The line shown in place of an action the current role cannot take. */
export const PERMISSION_DENIED_MESSAGE =
  "You do not have permission to perform this action.";

/**
 * Portal paths in the Data & Finance section, guarded by `dataFinance.view`.
 *
 * Shared by the sidebar, the page guards and `middleware.ts`, so a direct URL
 * is refused by the same rule that hides the link.
 */
export const DATA_FINANCE_PATHS = [
  "/admin/membership-plans",
  "/admin/invoices",
  "/admin/payments",
  "/admin/payment-methods",
  "/admin/payroll",
  "/admin/history",
] as const;

/** Founder and Shareholder administration, guarded by `specialMembership.manage`. */
export const SPECIAL_MEMBERSHIPS_PATH = "/admin/special-memberships";

export function isSpecialMembershipsPath(pathname: string): boolean {
  return (
    pathname === SPECIAL_MEMBERSHIPS_PATH ||
    pathname.startsWith(`${SPECIAL_MEMBERSHIPS_PATH}/`)
  );
}

/** Staff and coach drop-in prices, guarded by `staffPrivilege.manage`. */
export const STAFF_PRIVILEGES_PATH = "/admin/staff-privileges";

export function isStaffPrivilegesPath(pathname: string): boolean {
  return (
    pathname === STAFF_PRIVILEGES_PATH || pathname.startsWith(`${STAFF_PRIVILEGES_PATH}/`)
  );
}

export function isDataFinancePath(pathname: string): boolean {
  return DATA_FINANCE_PATHS.some(
    (path) => pathname === path || pathname.startsWith(`${path}/`)
  );
}

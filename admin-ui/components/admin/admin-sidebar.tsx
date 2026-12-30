"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import Image from "next/image";
import { API_BASE_URL } from "@/lib/auth/constants";
import { authFetch, clearAuthTokenLocal } from "@/lib/auth/client-fetch";
import { useEffect, useState } from "react";
import { adminPaths } from "@/lib/admin-routes";
import { useRole } from "@/contexts/role-context";
import { PasswordModal } from "@/components/admin/password-modal";

type ProfileData = {
  fullName?: string | null;
  email?: string | null;
  roleName?: string | null;
  role?: string | null;
  profileImageUrl?: string | null;
};

type NavItem = { href: string; label: string; icon: string; id: string };

const mainNav: NavItem[] = [
  { href: adminPaths.dashboard, label: "Dashboard", icon: "fa-chart-pie", id: "dashboard" },
  { href: adminPaths.pos, label: "Front Desk POS", icon: "fa-cash-register", id: "pos" },
  { href: adminPaths.classes, label: "Class Schedule", icon: "fa-calendar-alt", id: "classes" },
  { href: adminPaths.workout, label: "Workout", icon: "fa-dumbbell", id: "workout" },
  { href: adminPaths.members, label: "Memberships", icon: "fa-users", id: "members" },
  { href: adminPaths.reports, label: "Attendance Reports", icon: "fa-clipboard-check", id: "reports" },
  { href: adminPaths.myAttendance, label: "My Attendance", icon: "fa-user-clock", id: "my-attendance" },
  { href: adminPaths.users, label: "User Management", icon: "fa-user-shield", id: "users" },
  { href: adminPaths.staffLeaves, label: "Staff Leave", icon: "fa-plane-departure", id: "staff-leaves" },
  { href: adminPaths.pt, label: "Personal Training", icon: "fa-id-badge", id: "pt" },
  { href: adminPaths.scan, label: "Barcode Scanner", icon: "fa-qrcode", id: "scan" },
  { href: adminPaths.scanCamera, label: "Webcam Scanner", icon: "fa-camera", id: "scan-camera" },
  { href: adminPaths.dropIn, label: "Drop In", icon: "fa-door-open", id: "drop-in" },
  { href: adminPaths.staffPrivileges, label: "Staff & Coach Pricing", icon: "fa-user-tag", id: "staff-privileges" },
  { href: adminPaths.loyalty, label: "Loyalty & Benefits", icon: "fa-gift", id: "loyalty" },
  { href: adminPaths.promoBanners, label: "Promo Banners", icon: "fa-bullhorn", id: "promo-banners" },
];

const dataNav: NavItem[] = [
  { href: adminPaths.membershipPlans, label: "Membership Plans", icon: "fa-ticket-alt", id: "membership-plans" },
  { href: adminPaths.specialMemberships, label: "Special Memberships", icon: "fa-crown", id: "special-memberships" },
  { href: adminPaths.invoices, label: "Payments & Invoices", icon: "fa-receipt", id: "invoices" },
  { href: adminPaths.payments, label: "Payments", icon: "fa-credit-card", id: "payments" },
  { href: adminPaths.paymentMethods, label: "Payment Method", icon: "fa-wallet", id: "payment-methods" },
  { href: adminPaths.payroll, label: "Coaches Payroll", icon: "fa-file-invoice-dollar", id: "payroll" },
  { href: adminPaths.history, label: "History", icon: "fa-history", id: "history" },
];

const configNav: NavItem[] = [
  { href: adminPaths.coachRates, label: "Coach Rates", icon: "fa-money-bill-wave", id: "coach-rates" },
  { href: adminPaths.agreements, label: "Agreement Documents", icon: "fa-file-signature", id: "agreements" },
  { href: adminPaths.settings, label: "Brand Settings", icon: "fa-sliders", id: "settings" },
  { href: adminPaths.systemSettings, label: "System Settings", icon: "fa-cog", id: "system-settings" },
];

/* Help is available to every role, so it is not filtered like the lists above. */
const supportNav: NavItem[] = [
  { href: adminPaths.help, label: "Help & Support", icon: "fa-circle-question", id: "help" },
];

/*
 * `collapsed` only ever narrows the desktop column, so every rule it adds is
 * prefixed `lg:` — below that breakpoint the same markup is the drawer, which
 * is always full width.
 */
function navButtonClasses(active: boolean, collapsed: boolean) {
  const base =
    "nav-item w-full flex items-center gap-3 px-4 py-3 rounded-xl text-sm transition " +
    (collapsed ? "lg:justify-center lg:gap-0 lg:px-0 " : "");
  if (active) {
    return base + "bg-sweat text-black font-bold";
  }
  return base + "hover:bg-fg/10 text-muted hover:text-fg";
}

function navLabelClasses(collapsed: boolean) {
  return "whitespace-nowrap" + (collapsed ? " lg:hidden" : "");
}

type Props = {
  /** Drawer state below `lg`. */
  open?: boolean;
  /** Narrowed to an icon rail from `lg` up, where the drawer does not apply. */
  collapsed?: boolean;
  onClose?: () => void;
  onToggleCollapse?: () => void;
};

export function AdminSidebar({
  open = false,
  collapsed = false,
  onClose,
  onToggleCollapse,
}: Props) {
  const pathname = usePathname();
  const { displayName, displayRole, currentRole, isPreviewing, can } = useRole();
  const [profile, setProfile] = useState<ProfileData | null>(null);
  const [changingPassword, setChangingPassword] = useState(false);

  const isSuperadmin = currentRole === "superadmin";

  // POS is a staff tool; Members must never see it.
  const filteredMainNav = mainNav.filter((item) => {
    if (item.id === "pos") return currentRole !== "member";
    if (item.id === "staff-privileges") return can("staffPrivilege.manage");
    if (item.id === "loyalty") return can("loyalty.read");
    if (item.id === "staff-leaves") return can("leave.apply");
    if (item.id === "my-attendance") return can("attendance.self");
    if (item.id === "reports") return can("attendance.report");
    return true;
  });

  /*
   * Each destination is hidden from a role the API would refuse anyway. The
   * ledger screens stay superadmin-only as before; the newer screens follow the
   * permission that guards their own actions, so the nav and the buttons inside
   * it cannot disagree.
   */
  // Data & Finance is withheld as a whole (Admin), so no empty heading is left.
  const filteredDataNav = !can("dataFinance.view") ? [] : dataNav.filter((item) => {
    if (!isSuperadmin && (item.id === "payments" || item.id === "payment-methods")) {
      return false;
    }
    if (item.id === "special-memberships") return can("specialMembership.manage");
    if (item.id === "invoices") return can("payment.read");
    if (item.id === "payroll") return can("finance.read");
    return true;
  });

  const filteredConfigNav = configNav.filter((item) => {
    // Pay rates are a superadmin concern: `coachRate.write` is theirs alone.
    if (item.id === "coach-rates") return isSuperadmin;
    if (item.id === "agreements") return can("agreement.readMember");
    if (item.id === "settings") return can("settings.write");
    if (item.id === "system-settings") return can("settings.write");
    return true;
  });

  useEffect(() => {
    authFetch(`${API_BASE_URL}/api/v1/auth/profile`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((data: ProfileData | null) => { if (data) setProfile(data); })
      .catch(() => null);
  }, []);

  const name = profile?.fullName ?? displayName;
  const role = profile?.roleName ?? profile?.role ?? displayRole;
  const avatarUrl = profile?.profileImageUrl
    || `https://ui-avatars.com/api/?name=${encodeURIComponent(name)}&background=random`;

  async function logout() {
    clearAuthTokenLocal();
    try {
      await fetch("/api/auth/logout", { method: "POST", credentials: "include" });
    } catch {
      // ignore
    }
    window.location.replace("/login");
  }

  function renderNavItem(item: NavItem) {
    return (
      <Link
        key={item.href}
        href={item.href}
        id={`nav-${item.id}`}
        onClick={onClose}
        title={collapsed ? item.label : undefined}
        className={navButtonClasses(pathname === item.href, collapsed)}
      >
        <i className={`fas ${item.icon} w-5 shrink-0 text-center`} aria-hidden />
        <span className={navLabelClasses(collapsed)}>{item.label}</span>
      </Link>
    );
  }

  function renderGroup(items: NavItem[], heading: string) {
    if (items.length === 0) return null;
    return (
      <div className="pt-4 mt-2 border-t border-border">
        <p
          className={`px-4 text-[10px] text-muted font-bold uppercase tracking-wider mb-2 ${collapsed ? "lg:hidden" : ""
            }`}
        >
          {heading}
        </p>
        {items.map(renderNavItem)}
      </div>
    );
  }

  return (
    <>
      <button
        type="button"
        aria-label="Close sidebar overlay"
        onClick={onClose}
        className={`fixed inset-0 z-30 bg-overlay transition-opacity lg:hidden ${open ? "opacity-100 pointer-events-auto" : "opacity-0 pointer-events-none"
          }`}
      />
      {/*
        * One element serves both layouts, so the two states are expressed on
        * different breakpoints rather than by unmounting: below `lg` it slides
        * as a drawer, at `lg` and up it narrows to an icon rail.
        *
        * The rail keeps the nav — and the hamburger that toggles it — on screen
        * instead of removing the column outright, so hiding the labels never
        * leaves the page without a way back.
        */}
      <aside
        id="admin-sidebar"
        className={`fixed inset-y-0 left-0 z-40 w-72 max-w-[85vw] bg-sidebar border-r border-border flex flex-col justify-between overflow-y-auto overflow-x-hidden transform transition-[transform,width] duration-200 lg:static lg:z-auto lg:max-w-none lg:translate-x-0 ${open ? "translate-x-0" : "-translate-x-full"
          } ${collapsed ? "lg:w-[76px]" : "lg:w-64"}`}
      >
        <div>
          {/*
            * Same height as the page header, so the two bottom borders line up
            * across the seam. The toggle leads the row: it lands on the same
            * spot whether the column is a rail or full width, so the control
            * does not move when it is used.
            */}
          <div
            className={`h-16 flex items-center gap-3 px-4 border-b border-border ${collapsed ? "lg:justify-center lg:px-3" : ""
              }`}
          >
            <button
              type="button"
              onClick={onClose}
              className="lg:hidden w-9 h-9 shrink-0 grid place-items-center rounded-lg text-fg-soft hover:text-fg hover:bg-fg/10 transition focus:outline-none focus-visible:ring-2 focus-visible:ring-sweat"
              aria-label="Close menu"
            >
              <i className="fas fa-times" aria-hidden />
            </button>
            <button
              type="button"
              onClick={onToggleCollapse}
              className="hidden lg:grid w-9 h-9 shrink-0 place-items-center rounded-lg text-fg-soft hover:text-fg hover:bg-fg/10 transition focus:outline-none focus-visible:ring-2 focus-visible:ring-sweat"
              aria-label={collapsed ? "Show menu labels" : "Hide menu labels"}
              aria-expanded={!collapsed}
              aria-controls="admin-sidebar"
              title={collapsed ? "Show menu labels" : "Hide menu labels"}
            >
              <i className="fas fa-bars" aria-hidden />
            </button>

            <div
              className={`flex items-center gap-3 min-w-0 ${collapsed ? "lg:hidden" : ""
                }`}
            >
              <div className="w-8 h-8 shrink-0 bg-sweat rounded flex items-center justify-center font-bold text-black font-display text-lg">
                S
              </div>
              <h1 className="font-display text-xl font-bold tracking-wider text-fg whitespace-nowrap">
                SWEATBOX <span className="text-accent-ink text-xs align-top">ADMIN</span>
              </h1>
            </div>
          </div>

          <nav
            className={`mt-4 px-4 space-y-1 pb-4 ${collapsed ? "lg:px-3" : ""}`}
          >
            {filteredMainNav.map(renderNavItem)}

            {renderGroup(filteredDataNav, "Data & Finance")}
            {renderGroup(filteredConfigNav, "Configuration")}

            <div className="pt-4 mt-2 border-t border-border">
              {supportNav.map(renderNavItem)}
            </div>
          </nav>
        </div>

        <div className={`p-4 border-t border-border mt-auto ${collapsed ? "lg:p-3" : ""}`}>
          <div
            className={`flex items-center gap-3 px-4 py-2 ${collapsed ? "lg:justify-center lg:px-0" : ""
              }`}
            title={collapsed ? `${name} · ${role}` : undefined}
          >
            <Image
              src={avatarUrl}
              alt=""
              width={32}
              height={32}
              className="w-8 h-8 shrink-0 rounded-full"
              unoptimized
            />
            <div className={`min-w-0 ${collapsed ? "lg:hidden" : ""}`}>
              <p className="text-sm font-bold text-fg truncate" id="logged-in-name">
                {name}
              </p>
              <p className="text-xs text-muted truncate" id="logged-in-role">
                {role}
                {isPreviewing ? " (preview)" : ""}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setChangingPassword(true)}
            title={collapsed ? "Change password" : undefined}
            className="mt-3 w-full bg-fg/5 hover:bg-fg/10 text-fg py-2 rounded-lg text-sm border border-border transition"
          >
            <i className={`fas fa-key ${collapsed ? "lg:mr-0" : ""} mr-2`} aria-hidden />
            <span className={collapsed ? "lg:hidden" : ""}>Change password</span>
          </button>
          <button
            type="button"
            onClick={logout}
            title={collapsed ? "Logout" : undefined}
            className="mt-3 w-full bg-fg/5 hover:bg-fg/10 text-fg py-2 rounded-lg text-sm border border-border transition"
          >
            <i className={`fas fa-sign-out-alt ${collapsed ? "lg:mr-0" : ""} mr-2`} aria-hidden />
            <span className={collapsed ? "lg:hidden" : ""}>Logout</span>
          </button>
        </div>
      </aside>
      {changingPassword ? <PasswordModal onClose={() => setChangingPassword(false)} /> : null}
    </>
  );
}

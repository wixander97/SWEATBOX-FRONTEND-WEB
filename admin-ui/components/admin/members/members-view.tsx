"use client";

import Image from "next/image";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { redirectToLoginIfUnauthorized } from "@/lib/auth/client-guard";
import { API_BASE_URL } from "@/lib/auth/constants";
import { authFetch } from "@/lib/auth/client-fetch";
import { downloadXlsx } from "@/lib/export";
import { EditMemberModal } from "@/components/admin/members/edit-member-modal";
import { QuickRegisterModal } from "@/components/admin/quick-register-modal";
import { MemberPointsModal } from "@/components/admin/loyalty/member-points-modal";
import { useRole } from "@/contexts/role-context";
import { MEMBER_TABS, type MemberTab } from "@/lib/member-tabs";
import {
  branchMembershipLabel,
  formatClassCredits,
  type ApiMember,
  type Branch,
  type MembershipPlan,
  type PagedResponse,
} from "@/components/admin/members/members.types";

type SortKey = keyof ApiMember;
type SortDir = "asc" | "desc";

export function MembersView({ initialTab = "all" }: { initialTab?: MemberTab }) {
  const { can } = useRole();
  // Registration goes through `POST /members/register`, which requires the
  // waiver, the house rules and a signature; editing is a separate permission.
  const canRegister = can("member.register");
  const canEdit = can("member.write");
  const canSeePoints = can("loyalty.read");
  const [pointsMember, setPointsMember] = useState<ApiMember | null>(null);
  const [registerOpen, setRegisterOpen] = useState(false);
  const [memberFilterTab, setMemberFilterTab] = useState<MemberTab>(initialTab);
  const [keyword, setKeyword] = useState("");
  const [members, setMembers] = useState<ApiMember[]>([]);
  const [page, setPage] = useState(1);
  const [pageSize] = useState(10);
  const [totalItems, setTotalItems] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  // Sort state
  const [sortKey, setSortKey] = useState<SortKey | null>(null);
  const [sortDir, setSortDir] = useState<SortDir>("asc");

  function toggleSort(key: SortKey) {
    if (sortKey === key) {
      setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    } else {
      setSortKey(key);
      setSortDir("asc");
    }
  }

  // Magic search state
  const [magicQuery, setMagicQuery] = useState("");
  const [magicResults, setMagicResults] = useState<ApiMember[]>([]);
  const [magicLoading, setMagicLoading] = useState(false);
  const [showDropdown, setShowDropdown] = useState(false);
  const searchWrapperRef = useRef<HTMLDivElement>(null);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  /** The search already applied to the table, which needs no suggestions. */
  const appliedQueryRef = useRef("");
  const loadIdRef = useRef(0);

  const [memberModal, setMemberModal] = useState<
    { mode: "edit"; member: ApiMember } | null
  >(null);
  const [branches, setBranches] = useState<Branch[]>([]);
  const [branchesLoading, setBranchesLoading] = useState(true);
  const [membershipPlans, setMembershipPlans] = useState<MembershipPlan[]>([]);
  const [membershipPlansLoading, setMembershipPlansLoading] = useState(true);

  useEffect(() => {
    async function loadBranches() {
      try {
        const res = await authFetch(`${API_BASE_URL}/api/v1/branches`);
        if (res.ok) {
          const data = (await res.json()) as Branch[];
          setBranches(data.filter((b) => b.isActive));
        }
      } catch {
        // silently fail, branches will be empty
      } finally {
        setBranchesLoading(false);
      }
    }
    void loadBranches();
  }, []);

  useEffect(() => {
    async function loadMembershipPlans() {
      try {
        const res = await authFetch(`${API_BASE_URL}/api/v1/membership-plans`);
        if (res.ok) {
          const data = (await res.json()) as MembershipPlan[];
          setMembershipPlans(data.filter((p) => p.isActive));
        }
      } catch {
        // silently fail, plans will be empty
      } finally {
        setMembershipPlansLoading(false);
      }
    }
    void loadMembershipPlans();
  }, []);

  const loadMembers = useCallback(
    async (q: string, tab: MemberTab, targetPage: number) => {
      // Only the newest request may fill the table: a slow answer for the
      // previous tab or search must not replace it.
      const loadId = ++loadIdRef.current;
      setLoading(true);
      setError("");
      const trimmed = q.trim();
      const params = new URLSearchParams({
        page: String(targetPage),
        pageSize: String(pageSize),
      });

      let endpoint: string;
      if (trimmed) {
        endpoint = `${API_BASE_URL}/api/v1/members/search`;
        params.set("keyword", trimmed);
      } else {
        // Every tab but "all" is its own endpoint, named like the tab.
        endpoint =
          tab === "all"
            ? `${API_BASE_URL}/api/v1/members`
            : `${API_BASE_URL}/api/v1/members/${tab}`;
        params.set("search", q);
      }
      let res: Response;
      let payload: ApiMember[] | PagedResponse<ApiMember>;
      try {
        res = await authFetch(`${endpoint}?${params.toString()}`, {
          cache: "no-store",
        });
        if (redirectToLoginIfUnauthorized(res.status)) return;
        payload = await res.json().catch(() => []);
      } catch {
        if (loadId !== loadIdRef.current) return;
        setError("Could not reach the server. Check your connection and try again.");
        setMembers([]);
        setTotalItems(0);
        setTotalPages(1);
        setLoading(false);
        return;
      }
      if (loadId !== loadIdRef.current) return;

      if (!res.ok) {
        const msg =
          typeof payload === "object" && !Array.isArray(payload)
            ? payload.message
            : "Failed to load member data";
        setError(msg || "Failed to load member data");
        setMembers([]);
        setTotalItems(0);
        setTotalPages(1);
        setLoading(false);
        return;
      }

      if (Array.isArray(payload)) {
        setMembers(payload);
        setTotalItems(payload.length);
        setTotalPages(1);
      } else {
        const list = payload.items || payload.data || [];
        const computedTotalItems =
          payload.totalCount ?? payload.totalItems ?? payload.total ?? list.length;
        const computedTotalPages =
          payload.totalPages ??
          payload.pageCount ??
          Math.max(1, Math.ceil(computedTotalItems / (payload.pageSize ?? pageSize)));
        setMembers(list);
        setTotalItems(computedTotalItems);
        setTotalPages(computedTotalPages);
      }
      setLoading(false);
    },
    [pageSize]
  );

  useEffect(() => {
    void loadMembers(keyword, memberFilterTab, page);
  }, [loadMembers, keyword, memberFilterTab, page]);

  // Magic search - debounced fetch from /api/v1/members/search
  useEffect(() => {
    if (debounceRef.current) clearTimeout(debounceRef.current);

    if (!magicQuery.trim()) {
      setMagicResults([]);
      setShowDropdown(false);
      return;
    }
    // Picking a suggestion or pressing Enter ran this search already.
    if (magicQuery === appliedQueryRef.current) return;

    let cancelled = false;
    debounceRef.current = setTimeout(async () => {
      setMagicLoading(true);
      try {
        const res = await authFetch(
          `${API_BASE_URL}/api/v1/members/search?keyword=${encodeURIComponent(magicQuery)}`,
          { cache: "no-store" }
        );
        if (cancelled || redirectToLoginIfUnauthorized(res.status)) return;
        if (res.ok) {
          const data = (await res.json()) as ApiMember[] | { items?: ApiMember[]; data?: ApiMember[] };
          const list = Array.isArray(data) ? data : (data.items ?? data.data ?? []);
          if (cancelled || appliedQueryRef.current === magicQuery) return;
          setMagicResults(list.slice(0, 8));
          setShowDropdown(true);
        }
      } catch {
        // Suggestions only; pressing Enter still searches and reports errors.
      } finally {
        setMagicLoading(false);
      }
    }, 300);

    return () => {
      cancelled = true;
      if (debounceRef.current) clearTimeout(debounceRef.current);
    };
  }, [magicQuery]);

  // Close dropdown when clicking outside
  useEffect(() => {
    function handleOutside(e: MouseEvent) {
      if (searchWrapperRef.current && !searchWrapperRef.current.contains(e.target as Node)) {
        setShowDropdown(false);
      }
    }
    document.addEventListener("mousedown", handleOutside);
    return () => document.removeEventListener("mousedown", handleOutside);
  }, []);

  /** Search covers every member, so it always shows under "All". */
  function applySearch(query: string) {
    appliedQueryRef.current = query;
    setMagicQuery(query);
    setKeyword(query);
    setShowDropdown(false);
    setMemberFilterTab("all");
    setPage(1);
  }

  function selectMagicResult(member: ApiMember) {
    applySearch(member.fullName || member.memberCode || "");
  }

  const displayMembers = useMemo(() => {
    if (!sortKey) return members;
    return [...members].sort((a, b) => {
      const av = a[sortKey] ?? "";
      const bv = b[sortKey] ?? "";
      const cmp =
        typeof av === "number" && typeof bv === "number"
          ? av - bv
          : String(av).localeCompare(String(bv));
      return sortDir === "asc" ? cmp : -cmp;
    });
  }, [members, sortKey, sortDir]);

  async function exportXlsx() {
    const fmtDate = (iso?: string | null) =>
      iso ? new Date(iso).toLocaleDateString("en-GB") : "-";
    const yesNo = (v?: boolean | null) => (v ? "Yes" : "No");
    const val = (s?: string | null) => s || "-";

    const header = [
      "Member Code",
      "Full Name",
      "Email",
      "Phone Number",
      "Gender",
      "Date of Birth",
      "Emergency Contact Name",
      "Emergency Contact Phone",
      "Emergency Contact Relation",
      "Injury / Allergies",
      "Membership Plan",
      "Membership Status",
      "Payment Status",
      "Remaining Credits",
      "Remaining Drop-In Visits",
      "Remaining PT Sessions",
      "Join Date",
      "Expiry Date",
      "Freeze Start Date",
      "Freeze End Date",
      "Home Club",
      "How Did You Hear About Us",
      "Address",
      "City",
      "Height (cm)",
      "Weight (kg)",
      "Profile Image URL",
      "Notes",
      "Waiver Signed",
      "PT Member",
      "Expired",
      "Active",
      "Other Club Memberships",
    ];
    const rows = displayMembers.map((m) => [
      val(m.memberCode),
      val(m.fullName),
      val(m.email),
      val(m.phoneNumber),
      val(m.gender),
      fmtDate(m.dateOfBirth),
      val(m.emergencyContactName),
      val(m.emergencyContactPhone),
      val(m.emergencyContactRelation),
      val(m.injuryAllergies),
      val(m.membershipPlanName),
      val(m.membershipStatus),
      val(m.paymentStatus),
      formatClassCredits(m, "0"),
      String(m.remainingDropInVisits ?? 0),
      String(m.remainingPtSessions ?? 0),
      fmtDate(m.joinDate),
      fmtDate(m.expiryDate),
      fmtDate(m.freezeStartDate),
      fmtDate(m.freezeEndDate),
      val(m.homeClubBranchName),
      val(m.membershipSource),
      val(m.address),
      val(m.city),
      String(m.heightCm ?? 0),
      String(m.weightKg ?? 0),
      val(m.profileImageUrl),
      val(m.notes),
      yesNo(m.isWaiverSigned),
      yesNo(m.isPtMember),
      yesNo(m.isExpired),
      yesNo(m.isActive),
      (m.branchMemberships ?? []).map(branchMembershipLabel).join("; "),
    ]);
    await downloadXlsx([header, ...rows], "members.xlsx");
  }

  return (
    <div className="bg-card rounded-xl border border-border overflow-hidden">
      <div className="p-4 sm:p-6 border-b border-border flex flex-col xl:flex-row xl:justify-between xl:items-center gap-4">
        <div className="flex gap-4 overflow-x-auto" data-help-target="members-tabs">
          {MEMBER_TABS.map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => {
                // A search ignores the tab, so opening one ends the search.
                applySearch("");
                setMemberFilterTab(tab.id);
              }}
              className={`text-sm font-bold pb-2 whitespace-nowrap transition border-b-2 ${memberFilterTab === tab.id
                ? "border-sweat text-accent-ink"
                : "border-transparent text-muted hover:text-fg"
                }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="flex flex-col sm:flex-row gap-3 sm:gap-4 sm:items-center sm:flex-wrap">
          {/* Magic Search */}
          <div ref={searchWrapperRef} className="relative w-full sm:w-72">
            <div className="relative">
              <i className="fas fa-search absolute left-3 top-1/2 -translate-y-1/2 text-muted text-xs pointer-events-none" aria-hidden />
              <input
                type="text"
                placeholder="Magic search member..."
                value={magicQuery}
                onChange={(e) => {
                  appliedQueryRef.current = "";
                  setMagicQuery(e.target.value);
                  if (!e.target.value) {
                    setKeyword("");
                    setPage(1);
                  }
                }}
                onFocus={() => {
                  if (magicResults.length > 0) setShowDropdown(true);
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    applySearch(magicQuery);
                  }
                  if (e.key === "Escape") {
                    setShowDropdown(false);
                  }
                }}
                required
                className="bg-sidebar border border-border text-fg pl-9 pr-4 py-2 rounded-lg text-sm w-full focus:outline-none focus:border-sweat"
              />
              {magicLoading && (
                <i className="fas fa-spinner fa-spin absolute right-3 top-1/2 -translate-y-1/2 text-muted text-xs" aria-hidden />
              )}
            </div>

            {showDropdown && magicResults.length > 0 && (
              <ul className="absolute z-50 top-full mt-1 w-full bg-sidebar border border-border rounded-lg shadow-xl overflow-hidden">
                {magicResults.map((m) => (
                  <li key={m.id}>
                    <button
                      type="button"
                      onMouseDown={(e) => {
                        e.preventDefault();
                        selectMagicResult(m);
                      }}
                      className="w-full text-left px-4 py-2.5 hover:bg-fg/5 flex items-center gap-3 transition"
                    >
                      <span className="w-7 h-7 rounded-full bg-fg/10 overflow-hidden inline-block shrink-0">
                        <Image
                          src={`https://ui-avatars.com/api/?name=${encodeURIComponent(m.fullName || "Member")}&background=random`}
                          alt=""
                          width={28}
                          height={28}
                          className="w-full h-full object-cover"
                          unoptimized
                        />
                      </span>
                      <span className="min-w-0">
                        <span className="block text-fg text-sm font-medium truncate">
                          {m.fullName || "-"}
                        </span>
                        {/* <span className="block text-muted text-xs truncate">
                          {m.memberCode || m.id} · {m.membershipType || "-"}
                        </span> */}
                      </span>

                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <button
            type="button"
            onClick={() => void exportXlsx()}
            data-help-target="members-export"
            className="bg-sidebar border border-border text-fg px-4 py-2 rounded-lg text-sm hover:bg-fg/5"
          >
            <i className="fas fa-file-export mr-2" aria-hidden />
            Export
          </button>

          {canRegister && (
            <button
              type="button"
              onClick={() => setRegisterOpen(true)}
              className="bg-sweat text-black px-4 py-2 rounded-lg text-sm font-bold hover:bg-yellow-400 transition"
            >
              <i className="fas fa-user-plus mr-2" aria-hidden />
              Register Customer
            </button>
          )}
        </div>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[860px] text-left text-sm text-muted">
          <thead className="bg-sidebar text-xs uppercase font-bold text-muted">
            <tr>
              {(
                [
                  { label: "ID", key: "memberCode" },
                  { label: "Member Name", key: "fullName" },
                  { label: "Email", key: "email" },
                  { label: "Home Club", key: "homeClubBranchName" },
                  { label: "Membership Plan", key: "membershipPlanName" },
                  { label: "Credits", key: "remainingCredits" },
                  { label: "Drop In Credit", key: "remainingDropInVisits" },
                  { label: "Status", key: "membershipStatus" },
                  { label: "Payment", key: "paymentStatus" },
                ] as { label: string; key: SortKey }[]
              ).map(({ label, key }) => (
                <th key={key} className="px-6 py-4">
                  <button
                    type="button"
                    onClick={() => toggleSort(key)}
                    className="flex items-center gap-1.5 hover:text-fg transition group"
                  >
                    {label}
                    <span className="flex flex-col leading-none text-[10px]">
                      <i
                        className={`fas fa-caret-up ${sortKey === key && sortDir === "asc"
                          ? "text-accent-ink"
                          : "text-muted group-hover:text-muted"
                          }`}
                        aria-hidden
                      />
                      <i
                        className={`fas fa-caret-down ${sortKey === key && sortDir === "desc"
                          ? "text-accent-ink"
                          : "text-muted group-hover:text-muted"
                          }`}
                        aria-hidden
                      />
                    </span>
                  </button>
                </th>
              ))}
              <th className="px-6 py-4 text-right text-xs uppercase font-bold text-muted">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {loading ? (
              <tr>
                <td className="px-6 py-6 text-muted" colSpan={10}>
                  Loading...
                </td>
              </tr>
            ) : error ? (
              <tr>
                <td className="px-6 py-6 text-danger" colSpan={10}>
                  {error}
                </td>
              </tr>
            ) : displayMembers.length === 0 ? (
              <tr>
                <td className="px-6 py-6 text-muted" colSpan={10}>
                  No member data available.
                </td>
              </tr>
            ) : (
              displayMembers.map((m) => (
                <tr key={m.id} className="table-row transition">
                  <td className="px-6 py-4 font-mono text-xs">
                    {m.memberCode || m.id}
                  </td>
                  <td className="px-6 py-4 font-bold text-fg">
                    {m.fullName || "-"}
                  </td>
                  <td className="px-6 py-4">{m.email || "—"}</td>
                  <td className="px-6 py-4">{m.homeClubBranchName || "—"}</td>
                  <td className="px-6 py-4">
                    {m.membershipPlanName || "—"}
                    {(m.branchMemberships ?? []).map((b) => (
                      <p key={b.id} className="text-xs text-accent-ink whitespace-nowrap mt-1">
                        + {branchMembershipLabel(b)}
                      </p>
                    ))}
                  </td>
                  <td className="px-6 py-4">{formatClassCredits(m)}</td>
                  <td className="px-6 py-4">{m.remainingDropInVisits ?? "-"}</td>
                  <td className="px-6 py-4 font-bold text-accent-ink">
                    {m.membershipStatus || "-"}
                  </td>
                  <td className="px-6 py-4 font-bold text-accent-ink">
                    {m.paymentStatus || "-"}
                  </td>


                  <td className="px-6 py-4 text-right whitespace-nowrap">
                    <div className="inline-flex items-center gap-2">
                      {canSeePoints ? (
                        <button
                          type="button"
                          onClick={() => setPointsMember(m)}
                          title="Loyalty points"
                          className="border border-border text-fg px-3 py-1.5 rounded-lg text-xs hover:bg-fg/5 transition inline-flex items-center gap-1.5"
                        >
                          <i className="fas fa-gift text-accent-ink" aria-hidden />
                          Points
                        </button>
                      ) : null}
                      {canEdit ? (
                        <button
                          type="button"
                          onClick={() => setMemberModal({ mode: "edit", member: m })}
                          className="bg-sweat text-black px-3 py-1.5 rounded-lg text-xs font-bold hover:bg-yellow-400 transition inline-flex items-center gap-1.5"
                        >
                          <i className="fas fa-edit" aria-hidden />
                          Edit
                        </button>
                      ) : null}
                      {!canEdit && !canSeePoints ? (
                        <span className="text-xs text-muted">-</span>
                      ) : null}
                    </div>
                  </td>
                </tr>
              )))}
          </tbody>
        </table>
      </div>
      <div className="px-4 sm:px-6 py-4 border-t border-border flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <p className="text-xs text-muted">
          Page {page} of {Math.max(1, totalPages)} • {totalItems} data
        </p>
        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={page <= 1 || loading}
            onClick={() => setPage((p) => Math.max(1, p - 1))}
            className="bg-sidebar border border-border text-fg px-3 py-1.5 rounded text-xs disabled:opacity-50"
          >
            Prev
          </button>
          <button
            type="button"
            disabled={page >= totalPages || loading}
            onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
            className="bg-sidebar border border-border text-fg px-3 py-1.5 rounded text-xs disabled:opacity-50"
          >
            Next
          </button>
        </div>
      </div>

      {memberModal?.mode === "edit" && (
        <EditMemberModal
          member={memberModal.member}
          branches={branches}
          branchesLoading={branchesLoading}
          membershipPlans={membershipPlans}
          membershipPlansLoading={membershipPlansLoading}
          onClose={() => setMemberModal(null)}
          onSuccess={() => void loadMembers(keyword, memberFilterTab, page)}
        />
      )}

      {pointsMember ? (
        <MemberPointsModal
          memberId={pointsMember.id}
          memberName={pointsMember.fullName || "-"}
          memberCode={pointsMember.memberCode || ""}
          onClose={() => setPointsMember(null)}
        />
      ) : null}

      <QuickRegisterModal
        open={registerOpen}
        onClose={() => setRegisterOpen(false)}
        branches={branches}
        submitLabel="Register Customer"
        onRegistered={() => {
          setPage(1);
          void loadMembers(keyword, memberFilterTab, 1);
        }}
      />
    </div>
  );
}

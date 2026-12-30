"use client";

import { useCallback, useEffect, useState } from "react";
import { API_BASE_URL } from "@/lib/auth/constants";
import { authFetch } from "@/lib/auth/client-fetch";
import { redirectToLoginIfUnauthorized } from "@/lib/auth/client-guard";
import { downloadXlsx } from "@/lib/export";
import {
  DropInDetailModal,
  type MemberDropInPass,
} from "./drop-in-detail-modal";
import { useLoad } from "@/components/admin/staff-leaves/leave-shared";
import { readPage } from "@/lib/api/client";
import type { PagedResponse } from "@/lib/api/http";
import { dropInPassStatusMeta } from "@/lib/api/drop-in-passes";
import { membershipExpiryLabel } from "@/lib/membership-display";
import { formatClassCredits } from "@/components/admin/members/members.types";

function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString("en-GB", {
    year: "numeric",
    month: "short",
    day: "2-digit",
  });
}

/**
 * The pass list read from the older `/api/member-drop-in-passes` endpoint.
 *
 * Only shown when the backend has no `/api/v1/drop-in/passes` yet (404), so
 * the Passes tab keeps working against an older deployment.
 */
export function LegacyDropInPassesList() {
  const [page, setPage] = useState(1);
  const [pageSize] = useState(10);
  const [detailMemberId, setDetailMemberId] = useState<string | null>(null);
  const [detailMemberName, setDetailMemberName] = useState("");
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");

  const loadPasses = useCallback(async () => {
    const params = new URLSearchParams({
      page: String(page),
      pageSize: String(pageSize),
    });
    if (search) params.set("search", search);
    const res = await authFetch(`${API_BASE_URL}/api/member-drop-in-passes?${params}`, {
      cache: "no-store",
    });
    if (redirectToLoginIfUnauthorized(res.status)) return null;
    const payload = (await res.json().catch(() => [])) as
      | MemberDropInPass[]
      | PagedResponse<MemberDropInPass>;
    if (!res.ok) {
      const message = Array.isArray(payload) ? undefined : payload.message;
      throw new Error(message || "Failed to load drop-in passes");
    }
    return readPage(payload, pageSize);
  }, [page, pageSize, search]);
  const { data, error, loading } = useLoad(loadPasses, "Failed to load drop-in passes");
  const passes = data?.items ?? [];
  const totalItems = data?.totalItems ?? 0;
  const totalPages = data?.totalPages ?? 1;

  // Debounce search input: commit search + reset page to 1 together so React 18
  // batches both into a single render (single load effect run, no double-fetch).
  useEffect(() => {
    const timer = setTimeout(() => {
      setSearch(searchInput.trim());
      setPage(1);
    }, 400);
    return () => clearTimeout(timer);
  }, [searchInput]);

  async function exportXlsx() {
    const val = (s?: string | null) => s || "—";
    const fmtDate = (iso?: string | null) => (iso ? formatDate(iso) : "—");

    const header = [
      "Member Name",
      "Member Code",
      "Email",
      "Phone",
      "Membership Status",
      "Remaining Credits",
      "Remaining PT Sessions",
      "Member Join Date",
      "Member Expiry Date",
      "Branch",
      "Total Visits",
      "Remaining Visits",
      "Purchased",
      "Expires",
      "Status",
    ];
    const rows = passes.map((p) => [
      val(p.member?.fullName),
      val(p.member?.memberCode),
      val(p.member?.email),
      val(p.member?.phoneNumber),
      val(p.member?.membershipStatus),
      formatClassCredits(p.member, "0"),
      String(p.member?.remainingPtSessions ?? 0),
      fmtDate(p.member?.joinDate),
      membershipExpiryLabel(p.member, formatDate, "—"),
      val(p.branch?.branchName),
      String(p.totalVisits),
      String(p.remainingVisits),
      fmtDate(p.purchasedAt),
      fmtDate(p.expiredAt),
      dropInPassStatusMeta(p).label,
    ]);
    await downloadXlsx([header, ...rows], "drop-in-passes.xlsx");
  }

  return (
    <div>
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-4">
        <p className="text-xs text-muted">Showing the legacy pass list from this backend.</p>
        <div className="flex flex-col sm:flex-row sm:items-center gap-3">
          <div className="relative">
            <i
              className={`fas fa-search absolute left-3 top-1/2 -translate-y-1/2 text-xs ${searchInput ? "text-accent-ink" : "text-muted"}`}
              aria-hidden
            />
            <input
              type="text"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search member / code / branch..."
              className="w-full sm:w-64 bg-sidebar border border-border text-fg text-sm rounded-lg pl-9 pr-9 py-2 focus:outline-none focus:border-sweat transition placeholder:text-muted"
            />
            {searchInput && (
              <button
                type="button"
                onClick={() => {
                  setSearchInput("");
                  setSearch("");
                  setPage(1);
                }}
                className="absolute right-2 top-1/2 -translate-y-1/2 text-muted hover:text-fg transition"
                aria-label="Clear search"
                title="Clear search"
              >
                <i className="fas fa-times text-xs" aria-hidden />
              </button>
            )}
          </div>
          <button
            type="button"
            onClick={() => void exportXlsx()}
            data-help-target="dropin-export"
            className="bg-sidebar border border-border text-fg px-4 py-2 rounded-lg text-sm hover:bg-fg/5 transition flex items-center gap-2"
          >
            <i className="fas fa-file-export" aria-hidden />
            Export
          </button>
        </div>
      </div>

      {loading ? (
        <div className="p-6 text-muted">Loading...</div>
      ) : error ? (
        <div className="p-6 text-danger">{error}</div>
      ) : passes.length === 0 ? (
        <div className="p-6 text-muted">
          No drop-in passes found{search ? ` for "${search}"` : ""}.
        </div>
      ) : (
        <>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[800px] text-left text-sm text-muted">
              <thead className="bg-sidebar text-xs uppercase font-bold text-muted">
                <tr>
                  <th className="px-6 py-4">Member Name</th>
                  <th className="px-6 py-4">Member Code</th>
                  <th className="px-6 py-4">Branch</th>
                  <th className="px-6 py-4 text-center">Total Visits</th>
                  <th className="px-6 py-4 text-center">Remaining</th>
                  <th className="px-6 py-4">Purchased</th>
                  <th className="px-6 py-4">Expires</th>
                  <th className="px-6 py-4">Status</th>
                  <th className="px-6 py-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {passes.map((p) => (
                  <tr key={p.id} className="hover:bg-fg/5 transition">
                    <td className="px-6 py-4 font-medium text-fg">
                      {p.member?.fullName ?? "—"}
                    </td>
                    <td className="px-6 py-4 font-mono text-xs text-accent-ink">
                      {p.member?.memberCode ?? "—"}
                    </td>
                    <td className="px-6 py-4 text-fg">
                      {p.branch?.branchName ?? "—"}
                    </td>
                    <td className="px-6 py-4 text-center text-fg">
                      {p.totalVisits}
                    </td>
                    <td className="px-6 py-4 text-center font-mono text-accent-ink font-semibold">
                      {p.remainingVisits}
                    </td>
                    <td className="px-6 py-4 text-muted">
                      {formatDate(p.purchasedAt)}
                    </td>
                    <td className="px-6 py-4 text-muted">
                      {formatDate(p.expiredAt)}
                    </td>
                    <td className="px-6 py-4">
                      <span
                        className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-bold border ${dropInPassStatusMeta(p).class}`}
                      >
                        {dropInPassStatusMeta(p).label}
                      </span>
                    </td>
                    <td className="px-6 py-4 text-right">
                      <button
                        type="button"
                        onClick={() => {
                          setDetailMemberId(p.memberId);
                          setDetailMemberName(p.member?.fullName ?? "");
                        }}
                        className="text-xs text-muted hover:text-fg border border-border px-2 py-1 rounded transition"
                      >
                        Detail
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {totalPages > 1 && (
            <div className="flex items-center justify-between mt-4">
              <span className="text-xs text-muted">Total {totalItems} item</span>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  disabled={page <= 1}
                  className="bg-sidebar border border-border text-muted px-3 py-1 rounded text-xs font-semibold hover:border-sweat hover:text-fg disabled:opacity-50 disabled:cursor-not-allowed transition"
                >
                  Prev
                </button>
                <span className="text-xs text-muted px-2 py-1">
                  {page} / {totalPages}
                </span>
                <button
                  type="button"
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  disabled={page >= totalPages}
                  className="bg-sidebar border border-border text-muted px-3 py-1 rounded text-xs font-semibold hover:border-sweat hover:text-fg disabled:opacity-50 disabled:cursor-not-allowed transition"
                >
                  Next
                </button>
              </div>
            </div>
          )}
        </>
      )}

      {detailMemberId && (
        <DropInDetailModal
          memberId={detailMemberId}
          memberName={detailMemberName}
          onClose={() => setDetailMemberId(null)}
        />
      )}
    </div>
  );
}

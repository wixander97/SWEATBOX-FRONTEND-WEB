"use client";

import { useMemo, useState } from "react";

import { DataTable, MemberCell } from "@/components/admin/special-memberships/shared";
import { SELECT_CLASS, useLoad } from "@/components/admin/staff-leaves/leave-shared";
import { Badge, type BadgeTone } from "@/components/ui/badge";
import { listPrivilegeRedemptions, type PrivilegeRedemption } from "@/lib/api/staff-privileges";
import { formatCurrency } from "@/lib/format";
import { jakartaDateTime } from "@/lib/jakarta-time";
import { PRODUCTS_LABEL } from "@/lib/staff-privileges";

const STATUS: Record<PrivilegeRedemption["status"], { tone: BadgeTone; label: string }> = {
  Used: { tone: "success", label: "Used" },
  Reserved: { tone: "info", label: "Awaiting payment" },
  Released: { tone: "neutral", label: "Not paid" },
};

const loadAll = () => listPrivilegeRedemptions();

/** Every booking a privilege priced, for all staff and coaches. */
export function RedemptionsTab() {
  const { data, error, loading, reload } = useLoad(
    loadAll,
    "Failed to load the redemption history"
  );
  const [search, setSearch] = useState("");
  const [role, setRole] = useState("");
  const [status, setStatus] = useState("");

  const rows = useMemo(() => {
    if (!data) return null;
    const term = search.trim().toLowerCase();
    return data.filter(
      (r) =>
        (!role || r.role === role) &&
        (!status || r.status === status) &&
        (!term ||
          [r.userName, r.memberName, r.memberCode, r.invoiceNo].some((text) =>
            (text ?? "").toLowerCase().includes(term)
          ))
    );
  }, [data, search, role, status]);

  return (
    <>
      <h3 className="text-base font-bold font-display uppercase text-fg">Redemption History</h3>
      <p className="text-xs text-muted mt-1 mb-4 max-w-2xl">
        Each drop-in bought with a privilege. An invoice that is never paid gives the use back.
      </p>
      <div className="flex flex-wrap gap-3 mb-4">
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search name / invoice..."
          aria-label="Search redemptions"
          className={`${SELECT_CLASS} w-full sm:w-72`}
        />
        <select
          value={role}
          onChange={(e) => setRole(e.target.value)}
          aria-label="Filter by role"
          className={SELECT_CLASS}
        >
          <option value="">Staff and coaches</option>
          <option value="Staff">Staff</option>
          <option value="Coach">Coaches</option>
        </select>
        <select
          value={status}
          onChange={(e) => setStatus(e.target.value)}
          aria-label="Filter by status"
          className={SELECT_CLASS}
        >
          <option value="">All statuses</option>
          {Object.entries(STATUS).map(([value, s]) => (
            <option key={value} value={value}>
              {s.label}
            </option>
          ))}
        </select>
      </div>
      <RedemptionTable rows={rows} error={error} loading={loading} onRetry={reload} />
    </>
  );
}

export function RedemptionTable({
  rows,
  error,
  loading,
  onRetry,
}: {
  rows: PrivilegeRedemption[] | null;
  error: string | null;
  loading: boolean;
  onRetry: () => void;
}) {
  return (
    <DataTable
      columns={["Date", "Staff / Coach", "Booked as", "Purchase", "Price", "Invoice", "Status"]}
      rows={rows}
      error={error}
      loading={loading}
      onRetry={onRetry}
      empty="No redemptions found"
      renderRow={(r) => (
        <tr key={r.id}>
          <td className="px-4 py-3 whitespace-nowrap">{jakartaDateTime(r.createdAt)}</td>
          <td className="px-4 py-3">
            <span className="block text-fg font-medium">{r.userName || "-"}</span>
            <span className="block text-[11px]">{r.role}</span>
          </td>
          <MemberCell name={r.memberName} code={r.memberCode} />
          <td className="px-4 py-3">
            {PRODUCTS_LABEL[r.product]}
            <span className="block text-xs">{r.branchName || "-"}</span>
          </td>
          <td className="px-4 py-3 whitespace-nowrap">
            <span className="text-fg">
              {r.finalPrice > 0 ? formatCurrency(r.finalPrice) : "Free"}
            </span>
            <span className="block text-xs line-through">{formatCurrency(r.normalPrice)}</span>
          </td>
          <td className="px-4 py-3 font-mono text-xs">{r.invoiceNo}</td>
          <td className="px-4 py-3">
            <Badge tone={STATUS[r.status]?.tone ?? "neutral"}>
              {STATUS[r.status]?.label ?? r.status}
            </Badge>
          </td>
        </tr>
      )}
    />
  );
}

"use client";

import { useCallback, useEffect, useState, type ReactNode } from "react";

import { useLoad } from "@/components/admin/staff-leaves/leave-shared";
import { inputClass } from "@/components/ui/field";
import { EmptyState, ErrorState, LoadingState } from "@/components/ui/table-states";
import { memberDisplayName, searchMembers } from "@/lib/api/members";

export type PickedMember = {
  id: string;
  name: string;
  code: string;
  homeClubId?: string | null;
  homeClubName?: string | null;
};

/** Search for one member by name, code, phone or email, and pick them. */
export function MemberPicker({
  id,
  value,
  onChange,
}: {
  id: string;
  value: PickedMember | null;
  onChange: (member: PickedMember | null) => void;
}) {
  const [query, setQuery] = useState("");
  const [term, setTerm] = useState("");

  useEffect(() => {
    const timer = setTimeout(() => setTerm(query.trim()), 300);
    return () => clearTimeout(timer);
  }, [query]);

  const load = useCallback(
    async () => (term.length >= 2 ? { term, members: await searchMembers(term) } : null),
    [term]
  );
  const { data, error } = useLoad(load, "Failed to search members");
  const wanted = query.trim();
  const members = data?.term === wanted ? data.members : null;

  if (value) {
    return (
      <div className="flex items-center justify-between gap-3 bg-sidebar border border-border rounded-lg px-4 py-3">
        <div className="min-w-0">
          <p className="text-sm font-bold text-fg truncate">{value.name}</p>
          <p className="text-[11px] font-mono text-accent-ink">{value.code}</p>
        </div>
        <button
          type="button"
          onClick={() => onChange(null)}
          className="text-xs text-muted hover:text-fg"
        >
          Change
        </button>
      </div>
    );
  }

  return (
    <div>
      <input
        id={id}
        type="text"
        autoComplete="off"
        className={inputClass()}
        placeholder="Search name, code, phone or email…"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
      />
      {wanted.length >= 2 && (
        <ul className="mt-1 max-h-56 overflow-y-auto rounded-lg border border-border bg-sidebar divide-y divide-border">
          {error ? (
            <li role="alert" className="px-4 py-2 text-xs text-danger">
              {error}
            </li>
          ) : !members ? (
            <li className="px-4 py-2 text-xs text-muted">Searching…</li>
          ) : members.length === 0 ? (
            <li className="px-4 py-2 text-xs text-muted">No members found.</li>
          ) : (
            members.map((m) => (
              <li key={m.id}>
                <button
                  type="button"
                  onClick={() =>
                    onChange({
                      id: m.id,
                      name: memberDisplayName(m),
                      code: m.memberCode || "",
                      homeClubId: m.homeClubBranchId,
                      homeClubName: m.homeClubBranchName,
                    })
                  }
                  className="w-full px-4 py-2 text-left hover:bg-fg/5"
                >
                  <span className="block text-sm text-fg">{memberDisplayName(m)}</span>
                  <span className="block text-[11px] text-muted">
                    {[m.memberCode, m.email, m.membershipPlanName].filter(Boolean).join(" · ")}
                  </span>
                </button>
              </li>
            ))
          )}
        </ul>
      )}
    </div>
  );
}

/** Heading, explanation and the tab's one action. */
export function TabHeader({
  title,
  children,
  action,
}: {
  title: string;
  children: ReactNode;
  action: { label: string; onClick: () => void; helpTarget: string };
}) {
  return (
    <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4 mb-4">
      <div className="max-w-2xl">
        <h3 className="text-base font-bold font-display uppercase text-fg">{title}</h3>
        <p className="text-xs text-muted mt-1">{children}</p>
      </div>
      <button
        type="button"
        onClick={action.onClick}
        data-help-target={action.helpTarget}
        className="shrink-0 bg-sweat text-black px-4 py-2 rounded-lg text-sm font-bold hover:bg-yellow-400 transition inline-flex items-center justify-center gap-2"
      >
        <i className="fas fa-plus" aria-hidden />
        {action.label}
      </button>
    </div>
  );
}

/** Table shell with its loading, error and empty states. */
export function DataTable<T>({
  columns,
  rows,
  error,
  loading,
  onRetry,
  empty,
  renderRow,
}: {
  columns: string[];
  rows: T[] | null;
  error: string | null;
  loading: boolean;
  onRetry: () => void;
  empty: string;
  renderRow: (row: T) => ReactNode;
}) {
  return (
    <div className="rounded-xl border border-border overflow-x-auto">
      <table className="w-full min-w-[820px] text-left text-sm text-muted" aria-busy={loading}>
        <thead className="bg-sidebar text-xs uppercase font-bold text-muted">
          <tr>
            {columns.map((column) => (
              <th key={column} scope="col" className="px-4 py-3">
                {column}
              </th>
            ))}
          </tr>
        </thead>
        <tbody
          className={`divide-y divide-border transition ${loading && rows ? "opacity-50" : ""}`}
        >
          {error ? (
            <ErrorState colSpan={columns.length} message={error} onRetry={onRetry} />
          ) : !rows ? (
            <LoadingState colSpan={columns.length} />
          ) : rows.length === 0 ? (
            <EmptyState colSpan={columns.length} title={empty} />
          ) : (
            rows.map(renderRow)
          )}
        </tbody>
      </table>
    </div>
  );
}

export function MemberCell({
  name,
  code,
  email,
}: {
  name: string;
  code?: string | null;
  email?: string | null;
}) {
  return (
    <td className="px-4 py-3">
      <span className="block text-fg font-medium">{name || "-"}</span>
      <span className="block text-[11px]">
        <span className="font-mono text-accent-ink">{code}</span>
        {email ? ` · ${email}` : ""}
      </span>
    </td>
  );
}

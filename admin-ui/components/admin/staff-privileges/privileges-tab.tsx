"use client";

import { useMemo, useState } from "react";

import { DataTable, MemberCell, TabHeader } from "@/components/admin/special-memberships/shared";
import { SELECT_CLASS, useLoad } from "@/components/admin/staff-leaves/leave-shared";
import { Badge, type BadgeTone } from "@/components/ui/badge";
import { Field, FormError, inputClass } from "@/components/ui/field";
import { ConfirmDialog } from "@/components/ui/modal";
import { useToast } from "@/components/ui/toast";
import { errorMessageOf } from "@/lib/api/http";
import {
  listPrivileges,
  revokePrivilege,
  setPrivilegeActive,
  type PrivilegeRole,
  type PrivilegeStatus,
  type StaffPrivilege,
} from "@/lib/api/staff-privileges";
import { formatCurrency } from "@/lib/format";
import { jakartaDate } from "@/lib/jakarta-time";
import {
  PRODUCTS_LABEL,
  STATUS_LABEL,
  privilegePriceLabel,
  privilegeUsageLabel,
} from "@/lib/staff-privileges";
import { PrivilegeFormModal } from "./privilege-form-modal";
import { PrivilegeHistoryModal } from "./privilege-history-modal";

const STATUS_TONE: Record<PrivilegeStatus, BadgeTone> = {
  Active: "success",
  Inactive: "neutral",
  Expired: "warning",
  UsedUp: "info",
  NotEmployed: "danger",
  Revoked: "danger",
};

const STATUSES = Object.keys(STATUS_TONE) as PrivilegeStatus[];

const load = () => listPrivileges();

type Pending = { action: "deactivate" | "revoke"; privilege: StaffPrivilege };

export function PrivilegesTab({ role }: { role: PrivilegeRole }) {
  const toast = useToast();
  const { data, error, loading, reload } = useLoad(load, "Failed to load privileges");
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("");
  const [form, setForm] = useState<{ privilege?: StaffPrivilege } | null>(null);
  const [history, setHistory] = useState<StaffPrivilege | null>(null);
  const [pending, setPending] = useState<Pending | null>(null);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState("");
  const noun = role === "Staff" ? "staff member" : "coach";

  const rows = useMemo(() => {
    if (!data) return null;
    const term = search.trim().toLowerCase();
    return data.filter(
      (p) =>
        p.role === role &&
        (!status || p.status === status) &&
        (!term ||
          [p.userName, p.userEmail, p.memberName, p.memberCode].some((text) =>
            (text ?? "").toLowerCase().includes(term)
          ))
    );
  }, [data, role, search, status]);

  function ask(action: Pending["action"], privilege: StaffPrivilege) {
    setActionError("");
    setReason("");
    setPending({ action, privilege });
  }

  async function activate(privilege: StaffPrivilege) {
    if (busy) return;
    setBusy(true);
    try {
      await setPrivilegeActive(privilege.id, true);
      toast.success("Privilege activated.", privilege.userName);
      reload();
    } catch (err) {
      toast.error("Could not activate the privilege.", errorMessageOf(err, "Please try again."));
    } finally {
      setBusy(false);
    }
  }

  async function confirm() {
    if (!pending || busy) return;
    setBusy(true);
    setActionError("");
    try {
      if (pending.action === "revoke") {
        await revokePrivilege(pending.privilege.id, reason.trim());
        toast.success("Privilege revoked.", pending.privilege.userName);
      } else {
        await setPrivilegeActive(pending.privilege.id, false);
        toast.success("Privilege deactivated.", pending.privilege.userName);
      }
      setPending(null);
      reload();
    } catch (err) {
      setActionError(errorMessageOf(err, "The privilege was not changed"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <TabHeader
        title={`${role} Privilege Pricing`}
        action={{
          label: `Create ${role} Privilege`,
          onClick: () => setForm({}),
          helpTarget: "staff-privilege-create",
        }}
      >
        A special drop-in price for one {noun}. They book in the customer app with their own
        customer account, and the price applies there and at the POS while they work here.
      </TabHeader>
      <div className="flex flex-wrap gap-3 mb-4">
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search name / email / member..."
          aria-label="Search privileges"
          className={`${SELECT_CLASS} w-full sm:w-72`}
        />
        <select
          value={status}
          onChange={(e) => setStatus(e.target.value)}
          aria-label="Filter by status"
          className={SELECT_CLASS}
        >
          <option value="">All statuses</option>
          {STATUSES.map((s) => (
            <option key={s} value={s}>
              {STATUS_LABEL[s]}
            </option>
          ))}
        </select>
      </div>
      <DataTable
        columns={[role, "Books as", "Price", "Branch", "Used", "Last day", "Status", ""]}
        rows={rows}
        error={error}
        loading={loading}
        onRetry={reload}
        empty={`No ${role.toLowerCase()} privileges found`}
        renderRow={(p) => (
          <tr key={p.id}>
            <td className="px-4 py-3">
              <span className="block text-fg font-medium">{p.userName || "-"}</span>
              <span className="block text-[11px]">{p.userEmail}</span>
              {p.note && <span className="block text-xs mt-1 max-w-56 break-words">{p.note}</span>}
            </td>
            <MemberCell name={p.memberName} code={p.memberCode} email={p.memberEmail} />
            <td className="px-4 py-3">
              <span className="text-fg whitespace-nowrap">
                {privilegePriceLabel(p, formatCurrency)}
              </span>
              <span className="block text-xs">{PRODUCTS_LABEL[p.products]}</span>
            </td>
            <td className="px-4 py-3">{p.branchId ? p.branchName || "-" : "All branches"}</td>
            <td className="px-4 py-3 whitespace-nowrap">{privilegeUsageLabel(p)}</td>
            <td className="px-4 py-3 whitespace-nowrap">
              {p.expiresAt ? jakartaDate(p.expiresAt) : "No expiry"}
            </td>
            <td className="px-4 py-3">
              <Badge tone={STATUS_TONE[p.status] ?? "neutral"}>
                {STATUS_LABEL[p.status] ?? p.status}
              </Badge>
            </td>
            <td className="px-4 py-3">
              <div className="flex justify-end gap-3 text-xs font-bold whitespace-nowrap">
                <button
                  type="button"
                  onClick={() => setHistory(p)}
                  aria-label={`History of the privilege for ${p.userName}`}
                  className="text-muted hover:text-fg"
                >
                  History
                </button>
                {p.status !== "Revoked" && (
                  <>
                    <button
                      type="button"
                      onClick={() => setForm({ privilege: p })}
                      aria-label={`Edit the privilege for ${p.userName}`}
                      className="text-accent-ink"
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => (p.isActive ? ask("deactivate", p) : void activate(p))}
                      aria-label={`${p.isActive ? "Deactivate" : "Activate"} the privilege for ${p.userName}`}
                      className={p.isActive ? "text-warning" : "text-success"}
                    >
                      {p.isActive ? "Deactivate" : "Activate"}
                    </button>
                    <button
                      type="button"
                      onClick={() => ask("revoke", p)}
                      aria-label={`Revoke the privilege for ${p.userName}`}
                      className="text-danger"
                    >
                      Revoke
                    </button>
                  </>
                )}
              </div>
            </td>
          </tr>
        )}
      />

      {form && (
        <PrivilegeFormModal
          role={role}
          privilege={form.privilege}
          onClose={() => setForm(null)}
          onSaved={(saved) => {
            toast.success(
              form.privilege ? "Privilege saved." : "Privilege created.",
              saved?.userName
            );
            reload();
          }}
        />
      )}
      {history && <PrivilegeHistoryModal privilege={history} onClose={() => setHistory(null)} />}
      <ConfirmDialog
        open={pending !== null}
        destructive
        busy={busy}
        title={pending?.action === "revoke" ? "Revoke this privilege?" : "Deactivate this privilege?"}
        confirmLabel={pending?.action === "revoke" ? "Revoke" : "Deactivate"}
        message={
          <div className="space-y-3">
            <p>
              <strong className="text-fg">{pending?.privilege.userName}</strong> goes back to the
              normal price at once.{" "}
              {pending?.action === "revoke"
                ? "This is permanent; the history is kept."
                : "You can activate it again later."}{" "}
              An invoice already opened at the special price can still be paid.
            </p>
            {pending?.action === "revoke" && (
              <Field label="Reason" htmlFor="privilege-revoke-reason">
                <input
                  id="privilege-revoke-reason"
                  value={reason}
                  maxLength={200}
                  onChange={(e) => setReason(e.target.value)}
                  className={inputClass()}
                />
              </Field>
            )}
            <FormError message={actionError} />
          </div>
        }
        onConfirm={() => void confirm()}
        onCancel={() => setPending(null)}
      />
    </>
  );
}

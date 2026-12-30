"use client";

import { useMemo, useState, type FormEvent } from "react";

import { SELECT_CLASS, useLoad } from "@/components/admin/staff-leaves/leave-shared";
import { Badge, type BadgeTone } from "@/components/ui/badge";
import { Field, FormError, InfoNote, inputClass } from "@/components/ui/field";
import { ConfirmDialog, Modal, SecondaryButton, SubmitButton } from "@/components/ui/modal";
import { useToast } from "@/components/ui/toast";
import { branchLabel, listBranches, type Branch } from "@/lib/api/branches";
import { errorMessageOf } from "@/lib/api/http";
import {
  cancelShareholderVoucher,
  createShareholderVoucher,
  listShareholderVouchers,
  listShareholders,
  type ShareholderVoucher,
  type ShareholderVoucherStatus,
} from "@/lib/api/special-memberships";
import { formatCurrencyInput, parseCurrencyInput } from "@/lib/currency";
import { formatCurrency, todayInJakarta } from "@/lib/format";
import { jakartaDate, jakartaDateTime, jakartaDayEndUtc } from "@/lib/jakarta-time";
import { DataTable, MemberCell, TabHeader } from "./shared";

const STATUS_TONE: Record<ShareholderVoucherStatus, BadgeTone> = {
  Issued: "success",
  Reserved: "info",
  Used: "neutral",
  Expired: "danger",
  Cancelled: "warning",
};

const STATUSES = Object.keys(STATUS_TONE) as ShareholderVoucherStatus[];

const loadVouchers = () => listShareholderVouchers();
const loadShareholders = () => listShareholders();
const loadBranches = () => listBranches();

/** Whole rupiah with thousands separators while typing; blank stays blank. */
function rupiahInput(raw: string): string {
  const digits = raw.replace(/\D/g, "");
  return digits ? formatCurrencyInput(Number(digits)) : "";
}

/** What happened to a voucher, for the History column. */
function history(v: ShareholderVoucher): string {
  if (v.status === "Used") {
    return [`Used ${jakartaDateTime(v.usedAt)}`, v.usedReference].filter(Boolean).join(" · ");
  }
  if (v.status === "Reserved") {
    return `Held by invoice ${v.usedReference || "-"} until it is paid or expires`;
  }
  return v.expiresAt ? `Expires ${jakartaDate(v.expiresAt)}` : "No expiry";
}

export function VouchersTab() {
  const toast = useToast();
  const { data, error, loading, reload } = useLoad(loadVouchers, "Failed to load vouchers");
  const { data: branchData } = useLoad(loadBranches, "Failed to load branches");
  const branches = branchData ?? [];
  const [status, setStatus] = useState("");
  const [search, setSearch] = useState("");
  const [creating, setCreating] = useState(false);
  const [cancelling, setCancelling] = useState<ShareholderVoucher | null>(null);
  const [busy, setBusy] = useState(false);
  const [cancelError, setCancelError] = useState("");

  const rows = useMemo(() => {
    if (!data) return null;
    const term = search.trim().toLowerCase();
    return data.filter(
      (v) =>
        (!status || v.status === status) &&
        (!term ||
          [v.code, v.memberName, v.memberCode].some((text) =>
            (text ?? "").toLowerCase().includes(term)
          ))
    );
  }, [data, status, search]);

  async function confirmCancel() {
    if (!cancelling || busy) return;
    setBusy(true);
    setCancelError("");
    try {
      await cancelShareholderVoucher(cancelling.id);
      toast.success("Voucher cancelled.", cancelling.code);
      setCancelling(null);
      reload();
    } catch (err) {
      setCancelError(errorMessageOf(err, "Failed to cancel the voucher"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <TabHeader
        title="Shareholder Vouchers"
        action={{
          label: "Create Voucher",
          onClick: () => setCreating(true),
          helpTarget: "shareholder-voucher-create",
        }}
      >
        A discount for one shareholder on the Shareholder Membership. Only that member can use
        it, once, while they are on the shareholder list.
      </TabHeader>
      <div className="flex flex-wrap gap-3 mb-4">
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search code / member..."
          aria-label="Search vouchers"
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
              {s}
            </option>
          ))}
        </select>
      </div>
      <DataTable
        columns={["Code", "Member", "Discount", "Branch", "Created", "Status", "History", ""]}
        rows={rows}
        error={error}
        loading={loading}
        onRetry={reload}
        empty="No vouchers found"
        renderRow={(v) => (
          <tr key={v.id}>
            <td className="px-4 py-3">
              <span className="font-mono text-xs font-bold text-accent-ink">{v.code}</span>
              {v.description && <span className="block text-xs">{v.description}</span>}
            </td>
            <MemberCell name={v.memberName} code={v.memberCode} />
            <td className="px-4 py-3 whitespace-nowrap">
              <span className="text-fg">{formatCurrency(v.amount)}</span>
              {v.minimumTransaction > 0 && (
                <span className="block text-xs">Min. {formatCurrency(v.minimumTransaction)}</span>
              )}
            </td>
            <td className="px-4 py-3">{branchName(branches, v.branchId)}</td>
            <td className="px-4 py-3 whitespace-nowrap">{jakartaDate(v.createdAt)}</td>
            <td className="px-4 py-3">
              <Badge tone={STATUS_TONE[v.status] ?? "neutral"}>{v.status}</Badge>
            </td>
            <td className="px-4 py-3 text-xs">{history(v)}</td>
            <td className="px-4 py-3 text-right">
              {v.status === "Issued" && (
                <button
                  type="button"
                  onClick={() => {
                    setCancelError("");
                    setCancelling(v);
                  }}
                  aria-label={`Cancel voucher ${v.code}`}
                  className="text-xs font-bold text-danger"
                >
                  Cancel
                </button>
              )}
            </td>
          </tr>
        )}
      />

      {creating && (
        <CreateVoucherModal
          branches={branches}
          onClose={() => setCreating(false)}
          onCreated={(voucher) => {
            toast.success("Voucher created.", voucher?.code);
            reload();
          }}
        />
      )}
      <ConfirmDialog
        open={cancelling !== null}
        destructive
        busy={busy}
        title="Cancel this voucher?"
        confirmLabel="Cancel voucher"
        message={
          <div className="space-y-3">
            <p>
              <strong className="text-fg">{cancelling?.code}</strong> for{" "}
              {cancelling?.memberName} can no longer be used. It stays in the list as history.
            </p>
            <FormError message={cancelError} />
          </div>
        }
        onConfirm={() => void confirmCancel()}
        onCancel={() => setCancelling(null)}
      />
    </>
  );
}

function branchName(branches: Branch[], id?: string | null): string {
  if (!id) return "All branches";
  const branch = branches.find((b) => b.id === id);
  return branch ? branchLabel(branch) : "-";
}

function CreateVoucherModal({
  branches,
  onClose,
  onCreated,
}: {
  branches: Branch[];
  onClose: () => void;
  onCreated: (voucher: ShareholderVoucher) => void;
}) {
  const shareholders = useLoad(loadShareholders, "Failed to load shareholders");
  const [memberId, setMemberId] = useState("");
  const [amount, setAmount] = useState("");
  const [minimum, setMinimum] = useState("");
  const [branchId, setBranchId] = useState("");
  const [expires, setExpires] = useState("");
  const [description, setDescription] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    const value = parseCurrencyInput(amount);
    if (!memberId) {
      setError("Choose a shareholder.");
      return;
    }
    if (!value || value <= 0) {
      setError("The discount must be greater than 0.");
      return;
    }
    if (expires && expires < todayInJakarta()) {
      setError("The expiry date cannot be in the past.");
      return;
    }
    const minimumTransaction = parseCurrencyInput(minimum);
    const expiresAt = expires ? jakartaDayEndUtc(expires) : null;
    setBusy(true);
    setError("");
    try {
      const voucher = await createShareholderVoucher({
        memberId,
        amount: value,
        ...(minimumTransaction ? { minimumTransaction } : {}),
        ...(branchId ? { branchId } : {}),
        ...(expiresAt ? { expiresAt } : {}),
        ...(description.trim() ? { description: description.trim() } : {}),
      });
      onCreated(voucher);
      onClose();
    } catch (err) {
      setError(errorMessageOf(err, "Failed to create the voucher"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal open onClose={onClose} busy={busy} title="Create Shareholder Voucher">
      <form onSubmit={submit} className="space-y-4">
        <InfoNote>
          The code is generated for you. It works once, on the Shareholder Membership only.
        </InfoNote>
        <Field
          label="Shareholder"
          htmlFor="voucher-member"
          required
          error={shareholders.error}
          hint={
            shareholders.data?.length === 0
              ? "Add the member under Shareholders first."
              : undefined
          }
        >
          <select
            id="voucher-member"
            value={memberId}
            onChange={(e) => setMemberId(e.target.value)}
            className={inputClass()}
          >
            <option value="">{shareholders.data ? "Select shareholder" : "Loading…"}</option>
            {(shareholders.data ?? []).map((s) => (
              <option key={s.memberId} value={s.memberId}>
                {[s.memberName, s.memberCode].filter(Boolean).join(" · ")}
              </option>
            ))}
          </select>
        </Field>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <Field label="Discount (Rp)" htmlFor="voucher-amount" required>
            <input
              id="voucher-amount"
              inputMode="numeric"
              value={amount}
              onChange={(e) => setAmount(rupiahInput(e.target.value))}
              className={inputClass()}
            />
          </Field>
          <Field label="Minimum transaction (Rp)" htmlFor="voucher-minimum">
            <input
              id="voucher-minimum"
              inputMode="numeric"
              value={minimum}
              onChange={(e) => setMinimum(rupiahInput(e.target.value))}
              className={inputClass()}
            />
          </Field>
          <Field label="Branch" htmlFor="voucher-branch">
            <select
              id="voucher-branch"
              value={branchId}
              onChange={(e) => setBranchId(e.target.value)}
              className={inputClass()}
            >
              <option value="">All branches</option>
              {branches.map((b) => (
                <option key={b.id} value={b.id}>
                  {branchLabel(b)}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Last day valid" htmlFor="voucher-expires" hint="Blank = no expiry.">
            <input
              id="voucher-expires"
              type="date"
              min={todayInJakarta()}
              value={expires}
              onChange={(e) => setExpires(e.target.value)}
              className={`[color-scheme:dark] ${inputClass()}`}
            />
          </Field>
        </div>
        <Field label="Description" htmlFor="voucher-description">
          <input
            id="voucher-description"
            value={description}
            maxLength={200}
            onChange={(e) => setDescription(e.target.value)}
            className={inputClass()}
          />
        </Field>
        <FormError message={error} />
        <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-3">
          <SecondaryButton onClick={onClose} disabled={busy}>
            Cancel
          </SecondaryButton>
          <SubmitButton submitting={busy}>Create</SubmitButton>
        </div>
      </form>
    </Modal>
  );
}

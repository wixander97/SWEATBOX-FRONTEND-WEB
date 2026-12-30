"use client";

import { useCallback, useRef, useState } from "react";

import { useLoad } from "@/components/admin/staff-leaves/leave-shared";
import { errorMessageOf } from "@/lib/api/http";
import { getPosCustomerPricing } from "@/lib/api/pos-pricing";
import { quoteShareholderVoucher } from "@/lib/api/special-memberships";
import { formatRupiah } from "@/lib/pos/cart";

export type AppliedVoucher = { code: string; discount: number };

/**
 * Optional voucher for a Shareholder Membership: picked from the ones this
 * member holds, or typed in.
 *
 * The backend quotes it for this member and plan, and checks it again when the
 * invoice is created; nothing about the discount is decided here.
 */
export function PosVoucherField({
  memberId,
  membershipPlanId,
  branchId,
  code,
  onCodeChange,
  applied,
  onApplied,
}: {
  memberId: string;
  membershipPlanId: string;
  /** The plan's branch, which the vouchers are listed for. */
  branchId?: string;
  code: string;
  onCodeChange: (code: string) => void;
  applied: AppliedVoucher | null;
  onApplied: (voucher: AppliedVoucher | null) => void;
}) {
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState("");
  const load = useCallback(
    async () =>
      branchId ? (await getPosCustomerPricing(memberId, branchId)).vouchers : [],
    [memberId, branchId]
  );
  const vouchers = useLoad(load, "Failed to load this member's vouchers");
  /** Editing the code makes the answer to an earlier check worthless. */
  const requestRef = useRef(0);

  function change(next: string) {
    requestRef.current++;
    setChecking(false);
    setError("");
    onCodeChange(next);
    onApplied(null);
  }

  function pick(next: string) {
    change(next);
    void apply(next);
  }

  async function apply(value = code) {
    const trimmed = value.trim();
    if (!trimmed) return;
    const request = ++requestRef.current;
    setChecking(true);
    setError("");
    try {
      const quote = await quoteShareholderVoucher({
        code: trimmed,
        membershipPlanId,
        memberId,
      });
      if (request !== requestRef.current) return;
      if (quote.valid) onApplied({ code: trimmed, discount: quote.discount });
      else setError(quote.message || "This voucher cannot be used.");
    } catch (err) {
      if (request === requestRef.current) {
        setError(errorMessageOf(err, "Failed to check the voucher"));
      }
    } finally {
      if (request === requestRef.current) setChecking(false);
    }
  }

  return (
    <div>
      <label htmlFor="pos-voucher" className="text-muted text-xs uppercase font-bold">
        Shareholder voucher
      </label>
      {vouchers.loading ? (
        <p className="mt-1 text-[11px] text-muted">Loading this member&apos;s vouchers…</p>
      ) : vouchers.error ? (
        <p role="alert" className="mt-1 text-[11px] text-danger">
          {vouchers.error}. You can still type the code.{" "}
          <button type="button" onClick={vouchers.reload} className="underline">
            Try again
          </button>
        </p>
      ) : vouchers.data?.length ? (
        <ul className="mt-1 space-y-1.5">
          {vouchers.data.map((v) => {
            const isApplied = applied?.code === v.code;
            return (
              <li key={v.id}>
                <button
                  type="button"
                  aria-pressed={isApplied}
                  disabled={!v.usable || checking}
                  onClick={() => (isApplied ? change("") : pick(v.code))}
                  className={`w-full rounded-lg border px-3 py-2 text-left disabled:cursor-not-allowed ${
                    isApplied ? "border-sweat bg-sweat/10" : "border-border bg-sidebar"
                  } ${v.usable ? "hover:border-sweat/50" : "opacity-70"}`}
                >
                  <span className="flex justify-between gap-3 text-xs">
                    <span className="font-mono text-fg">{v.code}</span>
                    <span className="font-semibold text-fg">{formatRupiah(v.amount)} off</span>
                  </span>
                  <span
                    className={`block text-[11px] ${v.usable ? "text-muted" : "text-warning"}`}
                  >
                    {v.usable ? v.description || "Available" : v.message}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="mt-1 text-[11px] text-muted">This member has no vouchers.</p>
      )}
      <div className="mt-2 flex gap-2">
        <input
          id="pos-voucher"
          value={code}
          onChange={(e) => change(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              void apply();
            }
          }}
          placeholder="Or type a voucher code"
          autoComplete="off"
          className="w-full bg-sidebar border border-border rounded-lg px-3 py-2 text-sm text-fg font-mono focus:outline-none focus:border-sweat"
        />
        {applied ? (
          <button
            type="button"
            onClick={() => change("")}
            className="shrink-0 bg-sidebar border border-border text-fg px-4 rounded-lg text-xs font-bold"
          >
            Remove
          </button>
        ) : (
          <button
            type="button"
            onClick={() => void apply()}
            disabled={checking || !code.trim()}
            className="shrink-0 bg-sidebar border border-border text-fg px-4 rounded-lg text-xs font-bold disabled:opacity-50"
          >
            {checking ? "Checking…" : "Apply"}
          </button>
        )}
      </div>
      {applied && (
        <p role="status" className="mt-1 text-[11px] text-success">
          Voucher applied: {formatRupiah(applied.discount)} off.
        </p>
      )}
      {error && (
        <p role="alert" className="mt-1 text-[11px] text-danger">
          {error}
        </p>
      )}
      {!applied && !error && code.trim() && !checking && (
        <p className="mt-1 text-[11px] text-muted">
          Apply the voucher, or clear it, before taking payment.
        </p>
      )}
    </div>
  );
}

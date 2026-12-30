"use client";

import { useRef, useState } from "react";

import { errorMessageOf } from "@/lib/api/http";
import { quoteShareholderVoucher } from "@/lib/api/special-memberships";
import { formatRupiah } from "@/lib/pos/cart";

export type AppliedVoucher = { code: string; discount: number };

/**
 * Optional voucher for a Shareholder Membership.
 *
 * The backend quotes it for this member and plan, and checks it again when the
 * invoice is created; nothing about the discount is decided here.
 */
export function PosVoucherField({
  memberId,
  membershipPlanId,
  code,
  onCodeChange,
  applied,
  onApplied,
}: {
  memberId: string;
  membershipPlanId: string;
  code: string;
  onCodeChange: (code: string) => void;
  applied: AppliedVoucher | null;
  onApplied: (voucher: AppliedVoucher | null) => void;
}) {
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState("");
  /** Editing the code makes the answer to an earlier check worthless. */
  const requestRef = useRef(0);

  function change(next: string) {
    requestRef.current++;
    setChecking(false);
    setError("");
    onCodeChange(next);
    onApplied(null);
  }

  async function apply() {
    const trimmed = code.trim();
    if (!trimmed || checking) return;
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
      <div className="mt-1 flex gap-2">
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
          placeholder="Optional"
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

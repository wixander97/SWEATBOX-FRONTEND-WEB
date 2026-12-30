"use client";

import { Badge, type BadgeTone } from "@/components/ui/badge";
import type { PosCustomerCategory, PosCustomerPricing, PosPrivilege } from "@/lib/api/pos-pricing";
import { jakartaDate } from "@/lib/jakarta-time";
import { formatRupiah } from "@/lib/pos/cart";
import { specialPriceRows } from "@/lib/pos/special-pricing";
import { PRODUCTS_LABEL, privilegePriceLabel } from "@/lib/staff-privileges";

const CATEGORY_TONE: Record<PosCustomerCategory, BadgeTone> = {
  Shareholder: "accent",
  Staff: "info",
  Coach: "info",
  "Regular Customer": "neutral",
};

/** "Coach Sari · 50% off · Single Visit". */
function privilegeLabel(privilege: PosPrivilege): string {
  return [
    `${privilege.role} ${privilege.employeeName}`.trim(),
    privilegePriceLabel(privilege, formatRupiah),
    PRODUCTS_LABEL[privilege.products],
  ].join(" · ");
}

type Props = {
  pricing: PosCustomerPricing | null;
  loading: boolean;
  error: string | null;
  onRetry: () => void;
};

/**
 * Who this customer is for pricing, what they pay less for at this branch, and
 * why anything they hold cannot be used. All of it is the backend's answer.
 */
export function PosSpecialPricing({ pricing, loading, error, onRetry }: Props) {
  if (!pricing) {
    return (
      <div className="mt-3 text-xs">
        {error && !loading ? (
          <p role="alert" className="text-danger">
            {error}. Prices are still checked at checkout.{" "}
            <button type="button" onClick={onRetry} className="underline">
              Try again
            </button>
          </p>
        ) : (
          loading && <p className="text-muted">Checking special prices…</p>
        )}
      </div>
    );
  }

  const prices = specialPriceRows(pricing);

  return (
    <section
      aria-label="Special pricing"
      className="mt-3 bg-sidebar rounded-lg border border-border px-3 py-2 space-y-2"
    >
      <div className="flex flex-wrap gap-1.5">
        {pricing.categories.map((category) => (
          <Badge key={category} tone={CATEGORY_TONE[category] ?? "neutral"}>
            {category}
          </Badge>
        ))}
      </div>

      <div>
        <p className="text-[11px] text-muted uppercase tracking-wide">Special prices here</p>
        {pricing.isFounder ? (
          <p className="text-xs text-fg-soft">Founder: every class is free.</p>
        ) : prices.length === 0 ? (
          <p className="text-xs text-muted">None. Normal prices apply.</p>
        ) : (
          prices.map((row) => (
            <div key={row.key} className="py-1">
              <div className="flex justify-between gap-3 text-xs">
                <span className="text-fg-soft">{row.label}</span>
                <span className="font-semibold text-accent-ink text-right">
                  {row.original != null && (
                    <s className="mr-1.5 font-normal text-muted">{formatRupiah(row.original)}</s>
                  )}
                  {formatRupiah(row.final)}
                </span>
              </div>
              <p className="text-[11px] text-muted">{row.reason}</p>
            </div>
          ))
        )}
        {pricing.privileges
          .filter((p) => !p.usable)
          .map((p) => (
            <p key={p.id} className="py-1 text-[11px] text-muted">
              {privilegeLabel(p)}
              <span className="block text-warning">{p.message}</span>
            </p>
          ))}
      </div>

      {(pricing.vouchers.length > 0 || pricing.shareholderPlan) && (
        <div>
          <p className="text-[11px] text-muted uppercase tracking-wide">Vouchers</p>
          {pricing.vouchers.length === 0 && <p className="text-xs text-muted">No vouchers.</p>}
          {pricing.vouchers.map((v) => (
            <div key={v.id} className="py-1">
              <div className="flex justify-between gap-3 text-xs">
                <span className="font-mono text-fg-soft">{v.code}</span>
                <span className={v.usable ? "font-semibold text-success" : "text-muted"}>
                  {formatRupiah(v.amount)} off
                </span>
              </div>
              <p className={`text-[11px] ${v.usable ? "text-muted" : "text-warning"}`}>
                {v.usable
                  ? `Add the Shareholder Membership, then pick it at checkout${
                      v.expiresAt ? ` · until ${jakartaDate(v.expiresAt)}` : ""
                    }`
                  : v.message}
              </p>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

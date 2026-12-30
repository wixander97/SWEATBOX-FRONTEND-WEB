import type { PosCustomerPricing } from "../api/pos-pricing";

/** One line of the customer panel's special pricing section. */
export type SpecialPriceRow = {
  key: string;
  label: string;
  /** Crossed out; absent when there is nothing off. */
  original?: number;
  final: number;
  reason: string;
};

/**
 * Everything this customer pays less for at this branch, and the Shareholder
 * Membership when they may buy it. Prices are the backend's own.
 */
export function specialPriceRows(pricing: PosCustomerPricing): SpecialPriceRow[] {
  const rows = pricing.dropInPrices
    .filter((p) => p.isEnabled !== false && p.finalPrice < p.price)
    .map((p): SpecialPriceRow => ({
      key: `dropin-${p.paymentCategory}`,
      label: p.name,
      original: p.price,
      final: p.finalPrice,
      reason: p.discountReason || "First transaction discount",
    }));
  if (pricing.shareholderPlan) {
    rows.unshift({
      key: "shareholder",
      label: pricing.shareholderPlan.name,
      final: pricing.shareholderPlan.price,
      reason: "Shareholders only",
    });
  }
  return rows;
}

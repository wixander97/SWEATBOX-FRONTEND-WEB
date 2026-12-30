import type { DropInProduct } from "@/lib/api/drop-in";
import type { DropInOption } from "@/lib/api/drop-in-options";
import type { CartItem } from "./cart";

/**
 * What the backend says one cart line will be charged.
 *
 * Every number here comes from the backend's own pricing — the quote endpoint
 * for a membership or PT package, the member-priced product list for a
 * drop-in. Nothing is decided here about who is eligible for which discount.
 */
export type LineQuote = {
  price: number;
  memberDiscount: number;
  firstTransactionDiscount: number;
  finalPrice: number;
  /** What `memberDiscount` is, in the backend's words. */
  discountReason?: string | null;
};

/**
 * The drop-ins a member may buy for one class, as the entitlement check lists
 * them. `price` stays the list price, which the checkout itemises discounts
 * against; `finalPrice` is what this member pays.
 */
export function memberDropInOptions(
  products: readonly DropInProduct[],
  label: (product: DropInProduct) => string
): DropInOption[] {
  return products
    .filter((p) => p.isEnabled !== false)
    .map((p): DropInOption => ({
      id: `${p.branchId}:${p.paymentCategory}`,
      label: label(p),
      kind: p.paymentCategory === 3 ? "single" : "pass",
      visits: p.isUnlimited ? 0 : (p.visits ?? 1),
      price: p.price,
      finalPrice: p.finalPrice,
      discountReason: p.discountReason,
      validityDays: p.validityDays,
      branchToken: "",
    }))
    .sort((a, b) => (a.kind === "single" ? 0 : 1) - (b.kind === "single" ? 0 : 1));
}

export type CartSummaryLine = {
  lineId: string;
  /** Backend list price, or the cart price when no quote is available. */
  subtotal: number;
  memberDiscount: number;
  firstTransactionDiscount: number;
  /** Shareholder voucher applied at checkout. */
  voucherDiscount?: number;
  /** What `memberDiscount` is; absent when there is none. */
  discountReason?: string;
  total: number;
  quoted: boolean;
};

export type CartSummary = {
  lines: CartSummaryLine[];
  subtotal: number;
  memberDiscount: number;
  firstTransactionDiscount: number;
  voucherDiscount: number;
  /** Member discount, first transaction discount and voucher. */
  discount: number;
  total: number;
  /** False when at least one line fell back to its cart price. */
  complete: boolean;
};

/** A drop-in product, priced for the member, as a line quote. */
export function dropInLineQuote(product: DropInProduct): LineQuote {
  const firstTransactionDiscount = product.firstTransactionDiscount ?? 0;
  return {
    price: product.price,
    memberDiscount: Math.max(0, (product.discount ?? 0) - firstTransactionDiscount),
    firstTransactionDiscount,
    finalPrice: product.finalPrice,
    ...(product.discountReason ? { discountReason: product.discountReason } : {}),
  };
}

/**
 * Subtotal, discount and total for the cart, from backend quotes.
 *
 * Each line is quoted on its own, so for an eligible customer every line comes
 * back carrying the first transaction discount. The customer only gets it once:
 * the POS settles payments one after another, and the backend spends the
 * discount when the first discounted payment is Paid, so it prices every later
 * payment without it. The summary therefore keeps the discount on the first
 * line (in checkout order) that the backend quoted it for and adds it back on
 * the rest. Which line qualifies is still entirely the backend's answer.
 *
 * A line without a quote (the request failed or is still loading) is counted
 * at its cart price and marks the summary incomplete.
 */
export function summarizeCart(
  items: CartItem[],
  quotes: Readonly<Record<string, LineQuote | undefined>>
): CartSummary {
  let firstTransactionTaken = false;

  const lines = items.map((item): CartSummaryLine => {
    const quote = quotes[item.lineId];
    if (!quote) {
      return {
        lineId: item.lineId,
        subtotal: item.price,
        memberDiscount: 0,
        firstTransactionDiscount: 0,
        total: item.price,
        quoted: false,
      };
    }

    let firstTransactionDiscount = Math.max(0, quote.firstTransactionDiscount);
    let total = quote.finalPrice;
    if (firstTransactionDiscount > 0) {
      if (firstTransactionTaken) {
        total += firstTransactionDiscount;
        firstTransactionDiscount = 0;
      } else {
        firstTransactionTaken = true;
      }
    }

    return {
      lineId: item.lineId,
      subtotal: quote.price,
      memberDiscount: Math.max(0, quote.memberDiscount),
      firstTransactionDiscount,
      ...(quote.memberDiscount > 0 && quote.discountReason
        ? { discountReason: quote.discountReason }
        : {}),
      total,
      quoted: true,
    };
  });

  return totals(lines);
}

/** The pricing fields of a backend payment (`PaymentResponseDto`). */
export type PricedPayment = {
  amount?: number;
  discount?: number;
  firstTransactionDiscount?: number;
  finalAmount?: number;
};

function totals(lines: CartSummaryLine[]): CartSummary {
  const sum = (pick: (line: CartSummaryLine) => number) =>
    lines.reduce((acc, line) => acc + pick(line), 0);
  const memberDiscount = sum((l) => l.memberDiscount);
  const firstTransactionDiscount = sum((l) => l.firstTransactionDiscount);
  const voucherDiscount = sum((l) => l.voucherDiscount ?? 0);
  return {
    lines,
    subtotal: sum((l) => l.subtotal),
    memberDiscount,
    firstTransactionDiscount,
    voucherDiscount,
    discount: memberDiscount + firstTransactionDiscount + voucherDiscount,
    total: sum((l) => l.total),
    complete: lines.every((l) => l.quoted),
  };
}

/**
 * The summary with a voucher the backend quoted for one line.
 *
 * The backend gives one discount per purchase, so the voucher replaces the
 * first transaction discount on that line rather than adding to it.
 */
export function applyVoucher(
  summary: CartSummary,
  lineId: string,
  voucherDiscount: number
): CartSummary {
  return totals(
    summary.lines.map((line) =>
      line.lineId === lineId
        ? {
            ...line,
            firstTransactionDiscount: 0,
            voucherDiscount,
            total: line.total + line.firstTransactionDiscount - voucherDiscount,
          }
        : line
    )
  );
}

/**
 * The summary once some of its payments exist.
 *
 * A created payment's own figures replace the line's quote: `finalAmount` is
 * what the backend will settle, whatever was quoted a moment earlier. Lines
 * still queued keep their quote.
 */
export function applyPayments(
  summary: CartSummary,
  payments: Readonly<Record<string, PricedPayment | null | undefined>>
): CartSummary {
  return totals(
    summary.lines.map((line) => {
      const payment = payments[line.lineId];
      if (!payment || payment.finalAmount == null) return line;
      const discount = payment.discount ?? 0;
      const firstTransactionDiscount = payment.firstTransactionDiscount ?? 0;
      // The payment reports one discount; the voucher part is what was quoted.
      const voucherDiscount = Math.min(
        line.voucherDiscount ?? 0,
        Math.max(0, discount - firstTransactionDiscount)
      );
      return {
        lineId: line.lineId,
        subtotal: payment.amount ?? payment.finalAmount + discount,
        memberDiscount: Math.max(0, discount - firstTransactionDiscount - voucherDiscount),
        firstTransactionDiscount,
        voucherDiscount,
        ...(line.discountReason ? { discountReason: line.discountReason } : {}),
        total: payment.finalAmount,
        quoted: true,
      };
    })
  );
}

export type PriceSummaryRow = {
  key: "subtotal" | "discount" | "member-discount" | "first-transaction" | "voucher" | "total";
  label: string;
  amount: number;
  /** Shown as "-Rp …". */
  negative?: boolean;
  /** Breakdown of the discount row, rendered indented. */
  detail?: boolean;
};

/** The backend's reason when every discounted line has the same one. */
function memberDiscountLabel(summary: CartSummary): string {
  const reasons = new Set(
    summary.lines.filter((l) => l.memberDiscount > 0).map((l) => l.discountReason ?? "")
  );
  const [only] = reasons;
  return reasons.size === 1 && only ? only : "Special price";
}

/**
 * Original price / Discount / Amount to pay, with the discount broken down when there is
 * one. The Discount row is always present, so a customer who is not eligible
 * plainly sees Rp 0 rather than a missing line.
 */
export function priceSummaryRows(summary: CartSummary): PriceSummaryRow[] {
  const rows: PriceSummaryRow[] = [
    { key: "subtotal", label: "Original price", amount: summary.subtotal },
    { key: "discount", label: "Discount", amount: summary.discount, negative: summary.discount > 0 },
  ];
  if (summary.memberDiscount > 0) {
    rows.push({
      key: "member-discount",
      label: memberDiscountLabel(summary),
      amount: summary.memberDiscount,
      negative: true,
      detail: true,
    });
  }
  if (summary.firstTransactionDiscount > 0) {
    rows.push({
      key: "first-transaction",
      label: "First transaction discount",
      amount: summary.firstTransactionDiscount,
      negative: true,
      detail: true,
    });
  }
  if (summary.voucherDiscount > 0) {
    rows.push({
      key: "voucher",
      label: "Shareholder voucher",
      amount: summary.voucherDiscount,
      negative: true,
      detail: true,
    });
  }
  rows.push({ key: "total", label: "Amount to pay", amount: summary.total });
  return rows;
}

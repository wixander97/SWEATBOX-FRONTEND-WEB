"use client";

import { useCallback, useMemo, useState } from "react";

import { errorMessageOf } from "@/lib/api/http";
import { useLoad } from "@/components/admin/staff-leaves/leave-shared";
import { bookedCountOf, createClassBooking, getClassEntitlement, remainingSlotsOf, type ApiClass, type ClassEntitlement } from "@/lib/api/classes";
import {
  dropInOptionSubtitle,
  loadDropInOptions,
  type DropInOption,
  type DropInOptionsResult,
} from "@/lib/api/drop-in-options";
import { memberDisplayName, type ApiMember } from "@/lib/api/members";
import { formatClassDate, weekdayName } from "@/lib/classes/schedule";
import { dropInProductLabel } from "@/lib/api/drop-in";
import { bookingCostLabel, isFounderType } from "@/lib/membership-display";
import { dropInCartItem, formatRupiah } from "@/lib/pos/cart";
import { memberDropInOptions } from "@/lib/pos/pricing";
import { PosCheckoutModal } from "./pos-checkout-modal";

type Props = {
  schedule: ApiClass;
  customer: ApiMember;
  /** Classes the member already has booked, to catch a duplicate before the call. */
  alreadyBookedScheduleIds: string[];
  /** Till's branch — the drop-in offered here is sold on it. */
  branchId: string;
  branchName: string;
  onClose: () => void;
  /** Fired after a booking lands, so the customer panel can refresh. */
  onBooked: (schedule: ApiClass) => void;
};

function Detail({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between items-baseline gap-3 py-1.5 border-b border-border/40 last:border-b-0">
      <span className="text-xs text-muted">{label}</span>
      <span className="text-sm text-fg-soft text-right">{value}</span>
    </div>
  );
}

/**
 * Whether a refused booking is about entitlement rather than about the class.
 *
 * `ClassBookingService` refuses for two very different reasons: the customer
 * has nothing to pay with (no active membership, no credits left, no valid
 * drop-in pass), or the class itself cannot take them (full, cancelled,
 * already started). Only the first is something money fixes, so only the first
 * opens the drop-in offer — a full class must never be answered with "buy a
 * drop-in".
 *
 * Matched on the backend's own wording, in both languages it answers in.
 */
function isEntitlementProblem(message: string): boolean {
  const text = message.toLowerCase();
  const blockers = [
    "penuh",
    "full",
    "capacity",
    "kapasitas",
    "dibatalkan",
    "cancel",
    "sudah dimulai",
    "started",
    "sudah booking",
    "already booked",
  ];
  if (blockers.some((word) => text.includes(word))) return false;

  const entitlement = [
    "membership",
    "member tidak",
    "credit",
    "kredit",
    "kuota",
    "drop-in",
    "drop in",
    "dropin",
    "pass",
    "expired",
    "kadaluarsa",
    "berakhir",
    "tidak aktif",
    "not active",
    "belum aktif",
    "belum bayar",
    "unpaid",
    "tidak memiliki",
    "no active",
    "not eligible",
    "tidak berhak",
  ];
  return entitlement.some((word) => text.includes(word));
}

/**
 * The drop-ins this member can buy for this class, at their own price. The
 * branch menu, at list price, is only for a backend that does not send them.
 */
async function offerFor(
  entitlement: ClassEntitlement | null,
  branchName: string
): Promise<DropInOptionsResult> {
  const products = entitlement?.dropInOptions ?? [];
  return products.length > 0
    ? { options: memberDropInOptions(products, dropInProductLabel), warning: null }
    : loadDropInOptions(branchName);
}

/**
 * Book a class for the customer at the counter.
 *
 * The booking itself posts straight to `POST /api/v1/class-bookings` — the same
 * endpoint the member app books through — so the booking shows up in the
 * member's app immediately and there is no second booking implementation to
 * keep in step. Every eligibility rule (active and paid membership, credits or
 * an unlimited plan, a plan that allows classes at all, capacity, drop-in pass
 * for another branch) stays with `ClassBookingService`; this modal shows the
 * backend's own message rather than re-deciding any of it.
 *
 * What it adds is the walk-in path, and it is why drop-ins are no longer a
 * shelf in the catalogue: when the refusal is about entitlement — no membership,
 * no credits, no valid drop-in pass — the front desk is offered the drop-in
 * tiers configured in System Settings (single visit, multi-visit pass), takes
 * the payment on the usual QRIS/EDC rails, and the booking is retried the
 * moment the backend reports the payment Paid. Same shape as the member app:
 * try to book, pay for a drop-in, get booked.
 */
export function PosBookClassModal({
  schedule,
  customer,
  alreadyBookedScheduleIds,
  branchId,
  branchName,
  onClose,
  onBooked,
}: Props) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);

  /** Drop-in tiers, loaded only once a sale is actually on the table. */
  const [offer, setOffer] = useState<DropInOptionsResult | null>(null);
  const [offerLoading, setOfferLoading] = useState(false);
  /** The tier being paid for right now, if any. */
  const [paying, setPaying] = useState<DropInOption | null>(null);
  /** True once a drop-in for this booking has been settled. */
  const [dropInPaid, setDropInPaid] = useState(false);

  /**
   * How the backend says this member would attend, asked before booking, with
   * the drop-in tiers when that is what they need. A failure here changes
   * nothing: the booking itself still decides, and still opens the offer.
   */
  const loadCheck = useCallback(async () => {
    const entitlement = await getClassEntitlement(customer.id, schedule.id);
    return {
      entitlement,
      offer: entitlement.requiresDropInPurchase ? await offerFor(entitlement, branchName) : null,
    };
  }, [customer.id, schedule.id, branchName]);
  const check = useLoad(loadCheck, "Failed to check the member's access");
  const entitlement = check.data?.entitlement;
  /** Every class is already theirs, so nothing is ever sold for one. */
  const founder =
    isFounderType(customer.membershipType) &&
    (customer.membershipStatus ?? "").toLowerCase() === "active";

  /**
   * The entitlement is the authority on whether to offer the button. It was
   * read before a drop-in was paid for, so it no longer counts after one.
   */
  const refused = !dropInPaid && entitlement?.canBook === false;
  const cost = dropInPaid ? null : bookingCostLabel(entitlement, customer);

  const duplicate =
    alreadyBookedScheduleIds.includes(schedule.id) || entitlement?.alreadyBooked === true;

  const openOffer = useCallback(async () => {
    if (offerLoading) return;
    setOfferLoading(true);
    try {
      // Asked again, because the first answer may predate the refusal.
      const latest = await getClassEntitlement(customer.id, schedule.id).catch(() => null);
      setOffer(await offerFor(latest, branchName));
    } finally {
      setOfferLoading(false);
    }
  }, [branchName, customer.id, schedule.id, offerLoading]);

  const book = useCallback(
    async (afterDropIn = false) => {
      if (busy || duplicate) return;
      setBusy(true);
      setError("");
      try {
        await createClassBooking({
          memberId: customer.id,
          classScheduleId: schedule.id,
        });
        setDone(true);
        setOffer(null);
        onBooked(schedule);
      } catch (err) {
        const message = errorMessageOf(err, "Failed to book class");
        setError(message);
        // The customer has nothing to book with: offer what they can buy.
        // After a drop-in has already been paid for, a second refusal is not
        // answered with a second sale — the front desk reads the message.
        if (!founder && !afterDropIn && !dropInPaid && isEntitlementProblem(message)) {
          void openOffer();
        }
      } finally {
        setBusy(false);
      }
    },
    [busy, duplicate, customer.id, schedule, onBooked, dropInPaid, openOffer, founder]
  );

  /** The drop-in settled; the class is booked on the strength of it. */
  const afterDropInPaid = useCallback(() => {
    setPaying(null);
    setOffer(null);
    setDropInPaid(true);
    void book(true);
  }, [book]);

  const shownOffer = offer ?? (dropInPaid ? null : (check.data?.offer ?? null));
  const options = shownOffer?.options ?? [];

  /*
   * The one line the drop-in sale consists of, built once per selected tier.
   * Rebuilding it on every render would hand the checkout a new `lineId` each
   * time and detach the payment steps it keys by that id.
   */
  const dropInItems = useMemo(
    () => (paying ? [dropInCartItem(paying, branchId, schedule.id)] : []),
    [paying, branchId, schedule.id]
  );

  return (
    <div
      className="fixed inset-0 bg-overlay z-50 flex items-center justify-center backdrop-blur-sm p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget && !busy && !paying) onClose();
      }}
    >
      <div className="bg-card w-full max-w-md rounded-2xl border border-border shadow-2xl p-5 sm:p-6 max-h-[90vh] overflow-y-auto">
        <div className="flex justify-between items-start mb-4">
          <div className="min-w-0">
            <h3 className="text-xl font-bold font-display uppercase text-fg truncate">
              Book Class
            </h3>
            <p className="text-xs text-muted mt-0.5 truncate">
              {memberDisplayName(customer)}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={busy || !!paying}
            className="text-muted hover:text-fg text-xl leading-none disabled:opacity-30"
            aria-label="Close"
          >
            ×
          </button>
        </div>

        <div className="bg-sidebar rounded-lg border border-border px-3 py-1 mb-4">
          <Detail label="Class" value={schedule.className} />
          <Detail label="Date" value={`${weekdayName(schedule.classDate)}, ${formatClassDate(schedule.classDate)}`} />
          <Detail
            label="Time"
            value={`${schedule.startTime?.slice(0, 5) ?? "-"} – ${schedule.endTime?.slice(0, 5) ?? "-"}`}
          />
          <Detail label="Coach" value={schedule.coachName ?? "-"} />
          <Detail label="Branch" value={schedule.branchName ?? "-"} />
          <Detail
            label="Slot"
            value={`${bookedCountOf(schedule)} / ${schedule.capacity ?? 0} filled · ${remainingSlotsOf(schedule)} left`}
          />
        </div>

        {done ? (
          <>
            <p className="text-sm text-success bg-green-500/10 border border-green-500/30 px-3 py-2.5 rounded">
              ✓ Class booked successfully. The booking appears in the member app immediately.
              {dropInPaid ? " The drop-in has been paid and recorded in Payments." : ""}
            </p>
            <button
              type="button"
              onClick={onClose}
              className="mt-4 w-full bg-sweat text-black py-2.5 rounded-lg text-sm font-bold hover:brightness-95 transition"
            >
              Done
            </button>
          </>
        ) : (
          <>
            {duplicate && (
              <p className="text-xs text-warning bg-yellow-500/10 border border-yellow-500/30 px-3 py-2 rounded mb-3">
                This member already has a booking for that class.
              </p>
            )}

            {!duplicate && !error && !dropInPaid && entitlement?.message && (
              <p
                className={`text-xs px-3 py-2 rounded mb-3 border ${
                  entitlement.canBook
                    ? "text-success bg-green-500/10 border-green-500/30"
                    : "text-warning bg-yellow-500/10 border-yellow-500/30"
                }`}
              >
                {entitlement.message}
              </p>
            )}

            {error && (
              <p className="text-sm text-danger bg-red-500/10 border border-red-500/30 px-3 py-2 rounded mb-3">
                {error}
              </p>
            )}

            {dropInPaid && !done && (
              <p className="text-xs text-warning bg-yellow-500/10 border border-yellow-500/30 px-3 py-2 rounded mb-3">
                The drop-in has been paid. If the booking is still rejected, do not charge
                again — check the pass in the Drop In menu, then retry the booking.
              </p>
            )}

            {(offerLoading || check.loading) && (
              <p className="text-xs text-muted flex items-center gap-2 mb-3">
                <span className="h-3 w-3 animate-spin rounded-full border-2 border-muted border-t-transparent" />
                {offerLoading ? "Loading drop-in options…" : "Checking the member's access…"}
              </p>
            )}

            {shownOffer && !offerLoading && (
              <div className="mb-4">
                <p className="text-[11px] font-bold uppercase tracking-wider text-muted mb-1">
                  Pay for drop-in
                </p>
                <p className="text-[11px] text-muted mb-2">
                  This member has no valid entitlement. Select a drop-in, take payment
                  now, and the class is booked automatically once the backend confirms
                  the payment.
                </p>

                {shownOffer.warning && (
                  <p className="text-[11px] text-warning bg-yellow-500/10 border border-yellow-500/30 px-3 py-2 rounded mb-2">
                    {shownOffer.warning}
                  </p>
                )}

                {options.length === 0 ? (
                  <p className="text-xs text-muted bg-sidebar border border-border px-3 py-2 rounded">
                    No drop-in options are available to sell at this branch.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {options.map((option) => (
                      <button
                        key={option.id}
                        type="button"
                        onClick={() => setPaying(option)}
                        className="w-full flex items-center gap-3 rounded-lg border border-border bg-sidebar hover:border-sweat px-4 py-3 text-left transition"
                      >
                        <i
                          className={`fas ${option.kind === "pass" ? "fa-ticket-alt" : "fa-door-open"} text-accent-ink w-5`}
                          aria-hidden
                        />
                        <span className="min-w-0 flex-1">
                          <span className="block text-sm font-bold text-fg truncate">
                            {option.label}
                          </span>
                          <span className="block text-[11px] text-muted">
                            {dropInOptionSubtitle(option)}
                          </span>
                          {option.finalPrice != null && option.finalPrice < option.price && (
                            <span className="block text-[11px] text-success">
                              {option.discountReason || "First transaction discount"}
                            </span>
                          )}
                        </span>
                        <span className="text-sm font-bold text-accent-ink shrink-0">
                          {option.finalPrice != null && option.finalPrice < option.price && (
                            <s className="block text-[11px] font-normal text-muted text-right">
                              {formatRupiah(option.price)}
                            </s>
                          )}
                          {formatRupiah(option.finalPrice ?? option.price)}
                        </span>
                      </button>
                    ))}
                  </div>
                )}

                <p className="text-[10px] text-muted mt-2">
                  Priced by the backend for this member at {branchName || "this branch"}. The
                  same price is charged at checkout.
                </p>
              </div>
            )}

            {!shownOffer && !duplicate && cost && (
              <p className="text-[11px] text-muted mb-3">{cost}</p>
            )}

            <button
              type="button"
              onClick={() => void book()}
              disabled={busy || duplicate || refused}
              className="w-full bg-sweat text-black py-2.5 rounded-lg text-sm font-bold hover:brightness-95 transition disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {busy ? "Booking…" : error ? "Try booking again" : "Book Class"}
            </button>

            {/* Escape hatch: sell a drop-in even when the refusal was worded in
                a way this screen did not recognise. */}
            {!founder &&
              !shownOffer &&
              !offerLoading &&
              (error ||
                (refused && !duplicate && isEntitlementProblem(entitlement?.message ?? ""))) && (
              <button
                type="button"
                onClick={() => void openOffer()}
                className="mt-2 w-full bg-sidebar border border-border text-fg-soft py-2 rounded-lg text-xs font-bold"
              >
                Sell a drop-in for this member
              </button>
            )}
          </>
        )}
      </div>

      {paying && (
        <PosCheckoutModal
          items={dropInItems}
          customer={customer}
          branchId={branchId}
          branchName={branchName}
          completeLabel="Continue to book class"
          onClose={() => setPaying(null)}
          onCompleted={afterDropInPaid}
        />
      )}
    </div>
  );
}

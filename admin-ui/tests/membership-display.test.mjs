// Membership labels, plan rules and the cost of a booking, plus the voucher in
// the POS total and who may manage special memberships.
//
// Run with `npm test` (Node's built-in runner, TypeScript stripped natively).
import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  bookingCostLabel,
  formatClassCredits,
  hasUnlimitedClasses,
  homeClubChoiceProblem,
  keepHomeClubLabel,
  membershipExpiryLabel,
  planAllowanceLabel,
  planPriceProblem,
  planValidityLabel,
  planValidityProblem,
  specialMembershipLabel,
} from "../lib/membership-display.ts";
import { applyPayments, applyVoucher, priceSummaryRows, summarizeCart } from "../lib/pos/pricing.ts";
import { isSpecialMembershipsPath, roleCan } from "../lib/rbac.ts";

const show = (value) => value.slice(0, 10);

describe("expiry", () => {
  it("a membership without an expiry date never expires", () => {
    assert.equal(
      membershipExpiryLabel({ membershipPlanId: "p", expiryDate: null }, show),
      "Never expires"
    );
    assert.equal(
      membershipExpiryLabel({ membershipType: "Founder" }, show),
      "Never expires"
    );
  });

  it("shows the date when there is one", () => {
    assert.equal(
      membershipExpiryLabel({ membershipPlanId: "p", expiryDate: "2027-06-30T16:59:59Z" }, show),
      "2027-06-30"
    );
  });

  it("no membership, or one not paid for, has nothing to expire", () => {
    assert.equal(membershipExpiryLabel({ expiryDate: null }, show), "-");
    assert.equal(membershipExpiryLabel(null, show), "-");
    assert.equal(
      membershipExpiryLabel({ membershipPlanId: "p", membershipStatus: "PendingPayment" }, show),
      "-"
    );
  });
});

describe("class allowance", () => {
  it("a weekly limit wins over the unlimited flag", () => {
    const limited = { isUnlimitedClasses: true, remainingCredits: 0, weeklyBookingLimit: 5 };
    assert.equal(hasUnlimitedClasses(limited), false);
    assert.equal(formatClassCredits(limited), "5 bookings per week");
    assert.equal(
      formatClassCredits({ ...limited, weeklyBookingsRemaining: 3 }),
      "3 of 5 bookings left this week"
    );
  });

  it("unlimited, credits and nothing", () => {
    assert.equal(formatClassCredits({ isUnlimitedClasses: true, remainingCredits: 0 }), "Unlimited");
    assert.equal(formatClassCredits({ remainingCredits: 0 }), "0");
    assert.equal(formatClassCredits(undefined), "-");
  });

  it("labels only the special types", () => {
    assert.equal(specialMembershipLabel("Founder"), "Founder");
    assert.equal(specialMembershipLabel("shareholder"), "Shareholder");
    assert.equal(specialMembershipLabel("Unlimited"), null);
  });
});

describe("plans", () => {
  it("describes allowance and validity", () => {
    assert.equal(planAllowanceLabel({ isUnlimitedClasses: true }), "Unlimited classes");
    assert.equal(
      planAllowanceLabel({ isUnlimitedClasses: true, membershipType: "Limited" }),
      "Weekly booking limit"
    );
    assert.equal(planAllowanceLabel({ credits: 1 }), "1 credit");
    assert.equal(planValidityLabel({ membershipType: "Founder", validityDays: 0 }), "Never expires");
    assert.equal(planValidityLabel({ validityDays: 180 }), "180 days");
  });

  it("only Founder may be free and without validity", () => {
    assert.equal(planPriceProblem("Founder", "0"), null);
    assert.equal(planValidityProblem("Founder", "0"), null);
    for (const type of ["Shareholder", "Unlimited", ""]) {
      assert.match(planPriceProblem(type, "0"), /greater than 0/);
      assert.match(planValidityProblem(type, "0"), /greater than 0/);
    }
    assert.equal(planPriceProblem("Shareholder", "3600000"), null);
    assert.match(planPriceProblem("Unlimited", "1.5"), /whole/);
  });
});

describe("booking cost", () => {
  it("never mentions a credit deduction for an unlimited member", () => {
    const text = bookingCostLabel({ canBook: true, isUnlimited: true, creditsRequired: 0 }, null);
    assert.match(text, /No credits are used/);
    assert.match(bookingCostLabel(null, { isUnlimitedClasses: true }), /No credits are used/);
  });

  it("shows the week of the class for a limited membership", () => {
    assert.match(
      bookingCostLabel(
        {
          canBook: true,
          isUnlimited: false,
          creditsRequired: 0,
          weeklyBookingLimit: 5,
          weeklyBookingsRemaining: 2,
        },
        { weeklyBookingLimit: 5, weeklyBookingsRemaining: 4 }
      ),
      /2 of 5/
    );
  });

  it("names the credit or the drop-in visit", () => {
    assert.equal(
      bookingCostLabel({ canBook: true, creditsRequired: 1, remainingCredits: 4 }, null),
      "Uses 1 credit (4 available)."
    );
    assert.match(
      bookingCostLabel({ canBook: true, creditsRequired: 1, entitlementType: "DropIn" }, null),
      /drop-in visit/
    );
  });

  it("the loaded entitlement beats the member record", () => {
    assert.equal(
      bookingCostLabel({ canBook: true, isUnlimited: false, creditsRequired: 1 }, { isUnlimitedClasses: true }),
      "Uses 1 credit."
    );
    assert.equal(bookingCostLabel({ canBook: false }, { isUnlimitedClasses: true }), null);
  });
});

describe("voucher in the POS total", () => {
  const items = [{ lineId: "m", kind: "membership", name: "Shareholder", price: 3_600_000 }];
  const quoted = summarizeCart(items, {
    m: {
      price: 3_600_000,
      memberDiscount: 0,
      firstTransactionDiscount: 50_000,
      finalPrice: 3_550_000,
    },
  });

  it("replaces the first transaction discount, one discount per purchase", () => {
    const summary = applyVoucher(quoted, "m", 600_000);
    assert.equal(summary.total, 3_000_000);
    assert.equal(summary.discount, 600_000);
    assert.equal(summary.firstTransactionDiscount, 0);
    assert.equal(
      priceSummaryRows(summary).find((row) => row.key === "voucher").amount,
      600_000
    );
  });

  it("stays labelled as a voucher once the invoice exists", () => {
    const paid = applyPayments(applyVoucher(quoted, "m", 600_000), {
      m: { amount: 3_600_000, discount: 600_000, firstTransactionDiscount: 0, finalAmount: 3_000_000 },
    });
    assert.equal(paid.voucherDiscount, 600_000);
    assert.equal(paid.memberDiscount, 0);
    assert.equal(paid.total, 3_000_000);
  });

  it("no voucher, no row", () => {
    assert.equal(priceSummaryRows(quoted).some((row) => row.key === "voucher"), false);
  });
});

describe("permissions", () => {
  it("special memberships are Super Admin only", () => {
    assert.equal(roleCan("SuperAdmin", "specialMembership.manage"), true);
    for (const role of ["Admin", "Cashier", "Coach"]) {
      assert.equal(roleCan(role, "specialMembership.manage"), false);
    }
    assert.equal(isSpecialMembershipsPath("/admin/special-memberships"), true);
    assert.equal(isSpecialMembershipsPath("/admin/special-memberships/x"), true);
    assert.equal(isSpecialMembershipsPath("/admin/special-membershipsx"), false);
  });

  it("cancelling a whole day is for Admin and Super Admin", () => {
    assert.equal(roleCan("Admin", "class.cancelDay"), true);
    assert.equal(roleCan("Coach", "class.cancelDay"), false);
  });
});

describe("founder home club", () => {
  const atKedoya = { homeClubId: "k", homeClubName: "Kedoya" };

  it("names the club that is kept, or asks for one when there is none", () => {
    assert.equal(keepHomeClubLabel(atKedoya), "Keep current (Kedoya)");
    assert.equal(keepHomeClubLabel({ homeClubId: null }), "Select a home club");
    assert.equal(keepHomeClubLabel(null), "Select a home club");
  });

  it("only a member without a home club has to choose one", () => {
    assert.equal(homeClubChoiceProblem(atKedoya, ""), null);
    assert.equal(homeClubChoiceProblem({ homeClubId: null }, "p"), null);
    assert.match(homeClubChoiceProblem({ homeClubId: null }, ""), /no home club/);
  });

  it("moving a founder needs a different club", () => {
    assert.equal(homeClubChoiceProblem(atKedoya, "p", true), null);
    assert.match(homeClubChoiceProblem(atKedoya, "k", true), /already/);
    assert.match(homeClubChoiceProblem(atKedoya, "", true), /new home club/);
  });
});

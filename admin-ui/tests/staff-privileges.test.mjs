// Staff and coach privilege prices: labels, form rules and who may manage them.
import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { jakartaDateInput, jakartaDayEndUtc } from "../lib/jakarta-time.ts";
import { isStaffPrivilegesPath, roleCan } from "../lib/rbac.ts";
import {
  privilegeForm,
  privilegePriceLabel,
  privilegeTerms,
  privilegeUsageLabel,
} from "../lib/staff-privileges.ts";

const TODAY = "2026-12-30";
const form = (patch = {}) => ({ ...privilegeForm(), value: "50", ...patch });
const terms = (patch) => privilegeTerms(form(patch), TODAY, jakartaDayEndUtc).terms;
const error = (patch) => privilegeTerms(form(patch), TODAY, jakartaDayEndUtc).error;

describe("privilege form", () => {
  it("sends blanks as no limit, no expiry and every branch", () => {
    assert.deepEqual(terms(), {
      pricing: "Percentage",
      value: 50,
      products: "All",
      branchId: null,
      usageLimit: null,
      expiresAt: null,
      note: "",
    });
  });

  it("reads a typed price and percentage", () => {
    assert.equal(terms({ pricing: "FixedPrice", value: "40.000" }).value, 40000);
    assert.equal(terms({ value: "12,5" }).value, 12.5);
    assert.equal(terms({ pricing: "Free", value: "" }).value, 0);
  });

  it("the last day runs to the end of that day in Jakarta", () => {
    assert.equal(terms({ expires: "2026-12-31" }).expiresAt, "2026-12-31T16:59:59.000Z");
  });

  it("refuses what the API would refuse", () => {
    for (const value of ["", "0", "101", "abc"]) assert.match(error({ value }), /0%/);
    assert.match(error({ pricing: "FixedPrice", value: "0" }), /above Rp 0/);
    for (const usageLimit of ["0", "-1", "1.5", "x"]) assert.match(error({ usageLimit }), /at least 1/);
    assert.match(error({ expires: "2026-12-29" }), /past/);
  });

  it("an expired privilege can be edited without touching its date", () => {
    assert.ok(
      privilegeTerms(form({ expires: "2026-12-01" }), TODAY, jakartaDayEndUtc, "2026-12-01").terms
    );
  });

  it("editing opens with the saved terms and saves them unchanged", () => {
    const saved = {
      pricing: "FixedPrice",
      value: 40000,
      products: "DayPass",
      branchId: "b1",
      usageLimit: 5,
      expiresAt: "2027-01-31T16:59:59Z",
      note: "n",
    };
    const opened = privilegeForm(saved, jakartaDateInput(saved.expiresAt));
    assert.equal(opened.value, "40.000");
    assert.equal(opened.expires, "2027-01-31");
    assert.deepEqual(privilegeTerms(opened, TODAY, jakartaDayEndUtc).terms, {
      ...saved,
      expiresAt: "2027-01-31T16:59:59.000Z",
    });
  });
});

describe("privilege labels", () => {
  const rp = (n) => `Rp ${n}`;
  it("price and usage", () => {
    assert.equal(privilegePriceLabel({ pricing: "Free", value: 100 }, rp), "Free");
    assert.equal(privilegePriceLabel({ pricing: "Percentage", value: 25 }, rp), "25% off");
    assert.equal(privilegePriceLabel({ pricing: "FixedPrice", value: 40000 }, rp), "Rp 40000");
    assert.equal(privilegeUsageLabel({ usedCount: 2, usageLimit: 5 }), "2 of 5");
    assert.equal(privilegeUsageLabel({ usedCount: 2, usageLimit: null }), "2 · no limit");
  });
});

describe("permissions", () => {
  it("Super Admin and Admin only", () => {
    for (const role of ["SuperAdmin", "Admin"]) {
      assert.equal(roleCan(role, "staffPrivilege.manage"), true);
    }
    for (const role of ["Staff", "Coach", "Member", "Unknown"]) {
      assert.equal(roleCan(role, "staffPrivilege.manage"), false);
    }
    assert.equal(isStaffPrivilegesPath("/admin/staff-privileges"), true);
    assert.equal(isStaffPrivilegesPath("/admin/staff-privilegesx"), false);
  });
});

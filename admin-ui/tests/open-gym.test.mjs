// Open Gym slots: generation, overlap (as the server checks it) and grouping.
//
// Run with `npm test` (Node's built-in runner, TypeScript stripped natively).
import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  generateSlots,
  groupSlots,
  planProblem,
  runsOn,
  slotProblems,
  slotTimeToWire,
  timesOverlap,
} from "../lib/classes/open-gym.ts";

const slot = (startTime, endTime, capacity = 20) => ({ startTime, endTime, capacity });

const plan = {
  branchId: "b1",
  roomName: "Main Hall",
  daysOfWeek: [1, 3],
  beginDate: "2027-01-04",
  until: "",
};

const saved = (patch = {}) => ({
  id: "s1",
  branchId: "b1",
  roomName: "Main Hall",
  startTime: "09:00:00",
  endTime: "11:00:00",
  daysOfWeek: [1],
  startDate: "2027-01-01T00:00:00Z",
  endDate: null,
  noEndDate: true,
  isActive: true,
  ...patch,
});

describe("generateSlots", () => {
  it("07:00–19:00 every 2 hours gives six back-to-back slots", () => {
    const slots = generateSlots("07:00", "19:00", 120, 15);
    assert.equal(slots.length, 6);
    assert.deepEqual(slots[0], slot("07:00", "09:00", 15));
    assert.deepEqual(slots.at(-1), slot("17:00", "19:00", 15));
    assert.deepEqual(slotProblems(slots, plan, []), Array(6).fill(null));
  });

  it("leaves out a remainder shorter than a full slot", () => {
    assert.equal(generateSlots("07:00", "18:00", 120, 20).at(-1).endTime, "17:00");
  });

  it("gives nothing for an empty or impossible range", () => {
    assert.deepEqual(generateSlots("19:00", "07:00", 120, 20), []);
    assert.deepEqual(generateSlots("", "07:00", 120, 20), []);
    assert.deepEqual(generateSlots("07:00", "19:00", 0, 20), []);
  });

  it("sends times in the API's form", () => {
    assert.equal(slotTimeToWire("07:00"), "07:00:00");
    assert.equal(slotTimeToWire("07:00:00"), "07:00:00");
  });
});

describe("overlap", () => {
  it("touching slots do not overlap", () => {
    assert.equal(timesOverlap(slot("07:00", "09:00"), slot("09:00", "11:00")), false);
    assert.equal(timesOverlap(slot("07:00", "09:01"), slot("09:00", "11:00")), true);
  });

  it("finds a clash inside the form, on both rows", () => {
    const problems = slotProblems([slot("07:00", "09:00"), slot("08:00", "10:00")], plan, []);
    assert.match(problems[0], /slot 2/);
    assert.match(problems[1], /slot 1/);
  });

  const problemWith = (existing, patch = {}, ignoreId) =>
    slotProblems([slot("10:00", "12:00")], { ...plan, ...patch }, [existing], ignoreId)[0];

  it("clashes on a shared weekday at the same branch and location", () => {
    assert.match(problemWith(saved()), /09:00–11:00/);
    assert.match(problemWith(saved({ roomName: " main hall " })), /Overlaps/);
  });

  it("does not clash elsewhere, on other days, or with an inactive slot", () => {
    assert.equal(problemWith(saved({ branchId: "b2" })), null);
    assert.equal(problemWith(saved({ roomName: "Studio" })), null);
    assert.equal(problemWith(saved({ daysOfWeek: [2, 4] })), null);
    assert.equal(problemWith(saved({ isActive: false })), null);
  });

  it("does not clash with a slot that never runs in the same period", () => {
    const ended = saved({ endDate: "2027-01-03T00:00:00Z", noEndDate: false });
    assert.equal(problemWith(ended), null);
    const later = saved({ startDate: "2027-06-01T00:00:00Z" });
    assert.equal(problemWith(later, { until: "2027-05-31" }), null);
    assert.match(problemWith(later), /Overlaps/);
  });

  it("a daily slot clashes on every weekday", () => {
    const daily = saved({ frequency: "daily", daysOfWeek: [] });
    assert.equal(runsOn(daily).length, 7);
    assert.match(problemWith(daily), /Overlaps/);
  });

  it("ignores the slot being edited", () => {
    assert.equal(problemWith(saved(), {}, "s1"), null);
  });
});

describe("validation", () => {
  it("rejects missing or reversed times and an empty capacity", () => {
    const problems = slotProblems(
      [slot("", "09:00"), slot("12:00", "11:00"), slot("13:00", "14:00", 0)],
      plan,
      []
    );
    assert.match(problems[0], /start and an end/);
    assert.match(problems[1], /after the start/);
    assert.match(problems[2], /Capacity/);
  });

  it("checks the shared fields", () => {
    const full = { ...plan, coachId: "c1" };
    assert.equal(planProblem(full), null);
    assert.match(planProblem({ ...full, coachId: "" }), /coach on duty/);
    assert.match(planProblem({ ...full, daysOfWeek: [] }), /weekday/);
    assert.match(planProblem({ ...full, until: "2027-01-01" }), /end date/);
  });
});

describe("groupSlots", () => {
  it("groups by weekday from Monday, then branch, in time order", () => {
    const late = { ...saved({ id: "a", startTime: "17:00:00", daysOfWeek: [0, 1] }), branchName: "PIK 2" };
    const early = { ...saved({ id: "b", startTime: "07:00:00" }), branchName: "PIK 2" };
    const other = { ...saved({ id: "c", branchId: "b2" }), branchName: "Kedoya" };
    const groups = groupSlots([late, early, other]);
    assert.deepEqual(groups.map((g) => g.day), [1, 0]);
    assert.deepEqual(groups[0].branches.map((b) => b.branchName), ["Kedoya", "PIK 2"]);
    assert.deepEqual(groups[0].branches[1].slots.map((s) => s.id), ["b", "a"]);
  });
});

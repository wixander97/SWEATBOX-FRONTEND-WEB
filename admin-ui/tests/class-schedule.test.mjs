// Class Schedule: calendar periods, list query, filters and edit scope.
//
// Run with `npm test` (Node's built-in runner, TypeScript stripped natively).
import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  NO_FILTERS,
  addMonths,
  anchorFromList,
  ariaSort,
  cancellationSummary,
  classListQuery,
  classNameOptions,
  classStatusLabel,
  editTarget,
  effectiveFromFor,
  formatClassDate,
  gridHours,
  groupByDate,
  hasFilters,
  isClosedClass,
  isOpenGymClass,
  matchesSharedFilters,
  periodRange,
  periodTitle,
  shiftAnchor,
  toggleSort,
  visibleDays,
  weekdayName,
} from "../lib/classes/schedule.ts";

describe("calendar periods", () => {
  it("month covers whole weeks, Sunday first", () => {
    // February 2027 starts on a Monday and ends on a Sunday.
    const days = visibleDays("month", "2027-02-14");
    assert.equal(days[0], "2027-01-31");
    assert.equal(days.at(-1), "2027-03-06");
    assert.equal(days.length % 7, 0);
    assert.deepEqual(periodRange("month", "2027-02-14"), {
      start: "2027-02-01",
      end: "2027-02-28",
    });
  });

  it("a month that needs six weeks gets them", () => {
    assert.equal(visibleDays("month", "2027-05-10").length, 42);
  });

  it("week crosses month and year boundaries", () => {
    assert.deepEqual(periodRange("week", "2026-12-31"), {
      start: "2026-12-27",
      end: "2027-01-02",
    });
    assert.equal(visibleDays("week", "2026-12-31").length, 7);
  });

  it("day is that day alone", () => {
    assert.deepEqual(visibleDays("day", "2027-01-04"), ["2027-01-04"]);
  });

  it("moves by one period and clamps the end of the month", () => {
    assert.equal(shiftAnchor("month", "2027-01-31", 1), "2027-02-28");
    assert.equal(shiftAnchor("month", "2027-01-15", -1), "2026-12-15");
    assert.equal(shiftAnchor("week", "2026-12-31", 1), "2027-01-07");
    assert.equal(shiftAnchor("day", "2027-01-01", -1), "2026-12-31");
    assert.equal(addMonths("2028-03-31", -1), "2028-02-29");
  });

  it("titles name the period", () => {
    assert.equal(periodTitle("month", "2027-02-14"), "February 2027");
    assert.equal(periodTitle("week", "2026-12-31"), "27 Dec 2026 – 2 Jan 2027");
    assert.equal(periodTitle("day", "2027-01-04"), "Monday, 4 Jan 2027");
  });

  it("keeps the date from the list unless its range excludes it", () => {
    assert.equal(anchorFromList("2027-01-10", "", ""), "2027-01-10");
    assert.equal(anchorFromList("2027-01-10", "2027-01-01", "2027-01-31"), "2027-01-10");
    assert.equal(anchorFromList("2027-01-10", "2027-03-01", "2027-03-31"), "2027-03-01");
    assert.equal(anchorFromList("2027-01-10", "", "2026-12-31"), "2026-12-31");
  });

  it("widens the hours to fit early and late classes", () => {
    assert.deepEqual([gridHours([])[0], gridHours([]).at(-1)], [6, 21]);
    const hours = gridHours(["05:30:00", "22:15:00", null]);
    assert.deepEqual([hours[0], hours.at(-1)], [5, 22]);
  });
});

describe("class dates", () => {
  it("reads the date part only, whatever the time zone", () => {
    assert.equal(formatClassDate("2026-12-31T00:00:00Z"), "31 Dec 2026");
    assert.equal(weekdayName("2026-12-31T00:00:00Z"), "Thursday");
    assert.equal(formatClassDate(null), "-");
  });
});

describe("list sorting", () => {
  it("flips the same column and starts another ascending", () => {
    const first = toggleSort({ key: "date", dir: "desc" }, "coach");
    assert.deepEqual(first, { key: "coach", dir: "asc" });
    assert.deepEqual(toggleSort(first, "coach"), { key: "coach", dir: "desc" });
    assert.equal(ariaSort(first, "coach"), "ascending");
    assert.equal(ariaSort(first, "date"), "none");
  });
});

describe("list query", () => {
  it("sends status, filters and sort to the server", () => {
    const query = new URLSearchParams(
      classListQuery({
        page: 2,
        pageSize: 10,
        status: "cancelled",
        filters: {
          ...NO_FILTERS,
          search: " hyrox ",
          coachId: "c1",
          startDate: "2027-01-01",
          endDate: "2027-01-31",
        },
        sort: { key: "location", dir: "desc" },
      })
    );
    assert.deepEqual(Object.fromEntries(query), {
      page: "2",
      pageSize: "10",
      status: "cancelled",
      search: "hyrox",
      coachId: "c1",
      startDate: "2027-01-01",
      endDate: "2027-01-31",
      sortBy: "location",
      sortDir: "desc",
    });
  });

  it("leaves out All and blank filters", () => {
    const query = new URLSearchParams(
      classListQuery({
        page: 1,
        pageSize: 10,
        status: "all",
        filters: NO_FILTERS,
        sort: { key: "date", dir: "asc" },
      })
    );
    assert.equal(query.has("status"), false);
    assert.equal(query.has("branchId"), false);
    assert.equal(hasFilters(NO_FILTERS), false);
  });
});

describe("calendar filters", () => {
  const cls = {
    className: "Hyrox ",
    coachId: "c1",
    branchId: "b1",
    classDate: "2027-01-04T00:00:00Z",
    startTime: "09:00:00",
  };

  it("matches coach, class and location together", () => {
    assert.equal(matchesSharedFilters(cls, NO_FILTERS), true);
    assert.equal(
      matchesSharedFilters(cls, { coachId: "c1", className: "hyrox", branchId: "b1" }),
      true
    );
    assert.equal(matchesSharedFilters(cls, { ...NO_FILTERS, coachId: "c2" }), false);
    assert.equal(matchesSharedFilters(cls, { ...NO_FILTERS, className: "Hyrox Pro" }), false);
  });

  it("groups by date in time order", () => {
    const early = { ...cls, startTime: "06:45:00" };
    const other = { ...cls, classDate: "2027-01-05T00:00:00Z" };
    const byDate = groupByDate([cls, other, early]);
    assert.deepEqual(byDate.get("2027-01-04"), [early, cls]);
    assert.deepEqual(byDate.get("2027-01-05"), [other]);
  });

  it("lists each class name once", () => {
    assert.deepEqual(classNameOptions(["Yoga", "hyrox", " Hyrox", null, ""]), ["hyrox", "Yoga"]);
  });
});

describe("class status", () => {
  it("cancelled wins, and closed classes are not editable", () => {
    assert.equal(classStatusLabel({ isActive: false, isCancelled: true }), "Cancelled");
    assert.equal(classStatusLabel({ isActive: true, isCompleted: true }), "Completed");
    assert.equal(classStatusLabel({ isActive: true }), "Active");
    assert.equal(isClosedClass({ isActive: false, isCancelled: true }), true);
    assert.equal(isClosedClass({ isActive: true }), false);
  });

  it("recognises Open Gym from the flag, else the class type", () => {
    assert.equal(isOpenGymClass({ isOpenGym: false, classType: "Open Gym" }), false);
    for (const classType of ["Open Gym", "open-gym", "OPEN_GYM", "OpenGym"]) {
      assert.equal(isOpenGymClass({ classType }), true);
    }
    assert.equal(isOpenGymClass({ classType: "Strength" }), false);
  });
});

describe("edit scope", () => {
  const today = "2027-01-10";
  const inSeries = { id: "k1", seriesId: "s1" };

  it("never starts in the past", () => {
    assert.equal(effectiveFromFor("2027-01-04", today), today);
    assert.equal(effectiveFromFor("2027-01-18", today), "2027-01-18");
  });

  it("a class in a series needs an explicit choice", () => {
    assert.throws(() => editTarget(inSeries, null, "2027-01-18", today), /Choose/);
  });

  it("this class only goes to the occurrence", () => {
    assert.deepEqual(editTarget(inSeries, "one", "", today), { kind: "occurrence", id: "k1" });
    assert.deepEqual(editTarget({ id: "k2", seriesId: null }, null, "", today), {
      kind: "occurrence",
      id: "k2",
    });
  });

  it("this and future goes to the series from that date", () => {
    assert.deepEqual(editTarget(inSeries, "following", "2027-01-18", today), {
      kind: "series",
      seriesId: "s1",
      effectiveFrom: "2027-01-18",
    });
    assert.throws(() => editTarget(inSeries, "following", "2027-01-09", today), /past/);
  });
});

describe("cancellation summary", () => {
  it("counts what was returned", () => {
    assert.equal(
      cancellationSummary({ bookingsCancelled: 3, creditsRestored: 1, dropInVisitsRestored: 0 }),
      "3 bookings cancelled, 1 credit returned and 0 drop-in visits returned."
    );
  });
});

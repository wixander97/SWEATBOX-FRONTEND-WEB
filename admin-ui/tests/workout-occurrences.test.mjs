// Workout Management: ordering and searching the class occurrence picker, and
// which workouts may be deleted.
import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  isUpcoming,
  searchOccurrences,
  splitOccurrences,
  toOccurrence,
  weekdayShort,
} from "../lib/workout-occurrences.ts";
import { wasPublished } from "../lib/workouts.ts";

const NOW = { date: "2026-12-30", time: "14:00" };

function cls(id, classDate, startTime, extra = {}) {
  return {
    id,
    className: "CrossFit",
    coachName: "Budi Santoso",
    branchName: "Kedoya",
    classDate: `${classDate}T00:00:00Z`,
    startTime: `${startTime}:00`,
    endTime: `${String(Number(startTime.slice(0, 2)) + 1).padStart(2, "0")}:00:00`,
    ...extra,
  };
}

const ids = (list) => list.map((c) => c.id);

describe("occurrence order", () => {
  it("puts the soonest upcoming class first, then the latest past one", () => {
    const { upcoming, past } = splitOccurrences(
      [
        cls("nov", "2026-11-10", "07:00"),
        cls("far", "2030-01-14", "07:00"),
        cls("tonight", "2026-12-30", "18:00"),
        cls("morning", "2026-12-30", "07:00"),
        cls("tomorrow", "2026-12-31", "07:00"),
      ],
      NOW
    );
    assert.deepEqual(ids(upcoming), ["tonight", "tomorrow", "far"]);
    assert.deepEqual(ids(past), ["morning", "nov"]);
  });

  it("counts a class in progress as upcoming until it ends", () => {
    const running = cls("a", "2026-12-30", "13:30", { endTime: "14:30:00" });
    assert.equal(isUpcoming(running, NOW), true);
    assert.equal(isUpcoming(running, { ...NOW, time: "14:30" }), false);
    assert.equal(isUpcoming({ ...running, isCompleted: true }, NOW), false);
  });
});

describe("occurrence search", () => {
  const list = [
    cls("dec4", "2026-12-04", "07:00"),
    cls("dec14", "2026-12-14", "09:00", { className: "HYROX 4" }),
    cls("dec24", "2026-12-24", "17:00", {
      coachName: "Maya",
      branchName: "Senopati",
    }),
    cls("jan4", "2027-01-04", "07:00", { coachName: null, branchName: null }),
  ];
  const find = (query) => ids(searchOccurrences(list, query));

  it("matches class, coach and branch, ignoring case", () => {
    assert.deepEqual(find("hyrox"), ["dec14"]);
    assert.deepEqual(find("MAYA"), ["dec24"]);
    assert.deepEqual(find("senop"), ["dec24"]);
    assert.deepEqual(find("fit"), ["dec4", "dec24", "jan4"]);
  });

  it("combines words from different fields", () => {
    assert.deepEqual(find("crossfit kedoya dec"), ["dec4"]);
    assert.deepEqual(find("crossfit maya kedoya"), []);
  });

  it("reads a bare number as a day, not as part of one", () => {
    // The 14th is found only because its class is called HYROX 4.
    assert.deepEqual(find("4 dec"), ["dec4", "dec14"]);
    assert.deepEqual(find("crossfit 4 dec"), ["dec4"]);
    assert.deepEqual(find("24"), ["dec24"]);
  });

  it("accepts the usual ways of writing a date", () => {
    for (const query of [
      "2026-12-04",
      "04/12/2026",
      "4/12",
      "4-12-2026",
      "crossfit 04 December 2026",
      "crossfit, 4 dec, 2026",
    ]) {
      assert.deepEqual(find(query), ["dec4"], query);
    }
    assert.deepEqual(find("2026-12"), ["dec4", "dec14", "dec24"]);
    assert.deepEqual(find("2027"), ["jan4"]);
    assert.deepEqual(find("friday"), ["dec4"]);
  });

  it("matches start times", () => {
    assert.deepEqual(find("7:00"), ["dec4", "jan4"]);
    assert.deepEqual(find("17:"), ["dec24"]);
  });

  it("returns everything for a blank query", () => {
    assert.equal(find("  ").length, list.length);
  });
});

it("sends the browser only the fields the picker uses", () => {
  const slim = toOccurrence({
    ...cls("a", "2026-12-04", "07:00"),
    description: "long text",
    coachRate: 150000,
  });
  assert.equal("coachRate" in slim, false);
  assert.equal("description" in slim, false);
  assert.equal(slim.className, "CrossFit");
});

it("names the weekday of a class date", () => {
  assert.equal(weekdayShort("2026-12-04T00:00:00Z"), "Fri");
});

it("only never-published workouts can be deleted", () => {
  assert.equal(wasPublished(null), false);
  assert.equal(wasPublished({ effectiveStatus: "Draft" }), false);
  assert.equal(wasPublished({ effectiveStatus: "Scheduled" }), false);
  assert.equal(wasPublished({ effectiveStatus: "Published" }), true);
  assert.equal(
    wasPublished({ effectiveStatus: "Archived", publishedAt: "2026-12-01T06:00:00" }),
    true
  );
});

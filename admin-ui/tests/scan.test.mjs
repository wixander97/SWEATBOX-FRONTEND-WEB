import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { parseScan } from "../lib/scan/parse-scan.ts";
import {
  openSessions,
  resolveCoach,
  resolveCoachClass,
  resolveMember,
  resolvePt,
  scanRequestProblem,
} from "../lib/scan/resolve-scan.ts";
import {
  DUPLICATE_SCAN_WINDOW_MS,
  DuplicateGuard,
  SCAN_IDLE_MS,
  ScanBuffer,
} from "../lib/scan/scan-buffer.ts";

const COACH = "11111111-1111-4111-8111-111111111111";
const CLASS_A = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const CLASS_B = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";

/** Types `text` with a fixed gap and returns the time of the last key. */
function type(buffer, text, gap, start = 1000) {
  let at = start;
  [...text].forEach((char, i) => buffer.push(char, (at = start + i * gap)));
  return at;
}

describe("scan buffer", () => {
  it("returns a scanner burst on Enter", () => {
    const buffer = new ScanBuffer();
    const at = type(buffer, "MEMBER|MC-1234", 5);
    assert.equal(buffer.finish(at + 5, false), "MEMBER|MC-1234");
    assert.equal(buffer.isEmpty, true);
  });

  it("accepts a slow scanner as long as no pause reaches the timeout", () => {
    const buffer = new ScanBuffer();
    const at = type(buffer, "MC-1234", SCAN_IDLE_MS - 10);
    assert.equal(buffer.finish(at + 5, false), "MC-1234");
  });

  it("drops a fragment left over from before a pause", () => {
    const buffer = new ScanBuffer();
    const at = type(buffer, "junk", 5);
    const end = type(buffer, "MC-1234", 5, at + SCAN_IDLE_MS + 1);
    assert.equal(buffer.finish(end + 5, false), "MC-1234");
  });

  it("ignores Enter on its own and Enter long after the keys", () => {
    const buffer = new ScanBuffer();
    assert.equal(buffer.finish(10, false), null);
    const at = type(buffer, "MC-1234", 5);
    assert.equal(buffer.finish(at + SCAN_IDLE_MS + 1, false), null);
  });

  it("tells typing from scanning inside a field", () => {
    const buffer = new ScanBuffer();
    let at = type(buffer, "MC-12345", 120);
    assert.equal(buffer.finish(at + 100, true), null);
    at = type(buffer, "MC-12345", 10, at + 1000);
    assert.equal(buffer.finish(at + 10, true), "MC-12345");
  });

  it("reports where a new burst starts", () => {
    const buffer = new ScanBuffer();
    assert.equal(buffer.push("a", 0), true);
    assert.equal(buffer.push("b", 10), false);
    assert.equal(buffer.push("c", 11 + SCAN_IDLE_MS), true);
  });
});

describe("duplicate guard", () => {
  it("drops repeats, and keeps dropping while the code stays in view", () => {
    const guard = new DuplicateGuard();
    assert.equal(guard.isDuplicate("a", 0), false);
    assert.equal(guard.isDuplicate("a", 2000), true);
    assert.equal(guard.isDuplicate("a", 4000), true);
    assert.equal(guard.isDuplicate("a", 4000 + DUPLICATE_SCAN_WINDOW_MS), false);
  });

  it("lets a different code through at once", () => {
    const guard = new DuplicateGuard();
    guard.isDuplicate("a", 0);
    assert.equal(guard.isDuplicate("b", 1), false);
  });
});

describe("scan parsing", () => {
  it("reads every supported code", () => {
    const coach = { type: "coach", coachId: COACH, classScheduleId: CLASS_A };
    assert.deepEqual(parseScan(`COACH|${COACH}|${CLASS_A}`), coach);
    assert.deepEqual(parseScan(`coach| ${COACH} |${CLASS_A} `), coach);
    assert.deepEqual(
      parseScan(JSON.stringify({ coachId: COACH, classScheduleId: CLASS_A })),
      coach
    );
    assert.deepEqual(parseScan("MEMBER|MC-1"), { type: "member", memberCode: "MC-1" });
    assert.deepEqual(parseScan("MC-1"), { type: "member", memberCode: "MC-1" });
    assert.deepEqual(parseScan("PT|s1|m1"), { type: "pt", ptSessionId: "s1", memberId: "m1" });
  });

  it("reads codes that name only the person or session", () => {
    assert.deepEqual(parseScan(`COACH|${COACH}`), {
      type: "coach",
      coachId: COACH,
      classScheduleId: undefined,
    });
    assert.equal(parseScan(JSON.stringify({ coachId: COACH })).type, "coach");
    assert.equal(parseScan("PTCHECKIN|s1|m1").memberId, "m1");
    assert.equal(parseScan("PT|s1").memberId, undefined);
  });

  it("rejects malformed codes", () => {
    for (const raw of ["", "COACH|", "COACH| |x", "MEMBER|", "PT|", "{bad", "{}"]) {
      assert.equal(parseScan(raw).type, "invalid", raw);
    }
  });
});

const KEDOYA = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const PIK = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";
const OTHER_COACH = "22222222-2222-4222-8222-222222222222";
const TODAY = "2026-12-26";

const cls = (over = {}) => ({
  id: CLASS_A,
  className: "HIIT",
  coachId: COACH,
  branchId: KEDOYA,
  branchName: "Kedoya",
  classDate: `${TODAY}T00:00:00Z`,
  startTime: "07:00:00",
  endTime: "08:00:00",
  isActive: true,
  ...over,
});

describe("coach resolution", () => {
  const resolve = (classes, now = "06:55") => resolveCoach(COACH, KEDOYA, classes, now);

  it("sends the coach's only class", () => {
    const result = resolve([cls(), cls({ id: CLASS_B, coachId: OTHER_COACH, startTime: "09:00:00", endTime: "10:00:00" })]);
    assert.equal(result.kind, "send");
    assert.deepEqual(result.request.fields, { scanValue: COACH, classScheduleId: CLASS_A });
  });

  it("asks when the coach has several classes left", () => {
    const later = cls({ id: CLASS_B, startTime: "09:00:00", endTime: "10:00:00" });
    const result = resolve([cls(), later]);
    assert.equal(result.kind, "choose");
    assert.deepEqual(result.options.map((o) => o.id), [CLASS_A, CLASS_B]);
    assert.equal(resolve([cls(), later], "08:00").request.fields.classScheduleId, CLASS_B);
  });

  it("asks before opening a class while an earlier one is still on", () => {
    const evening = cls({ startTime: "19:00:00", endTime: "20:00:00" });
    const running = cls({ id: CLASS_B, coachId: OTHER_COACH, isSessionActive: true });
    assert.equal(resolve([running, evening], "07:30").kind, "choose");
    assert.equal(resolve([{ ...running, branchId: PIK }, evening], "07:30").kind, "send");
  });

  it("never offers a class that is cancelled, finished, over or another coach's", () => {
    for (const over of [
      { isCancelled: true },
      { isCompleted: true },
      { isActive: false },
      { endTime: "06:55:00" },
      { coachId: OTHER_COACH, assistantCoaches: [{ coachId: COACH }] },
    ]) {
      assert.match(resolve([cls(over)]).message, /no class left/, JSON.stringify(over));
    }
  });

  it("names the branch when the class is elsewhere", () => {
    assert.match(resolve([cls({ branchId: PIK, branchName: "PIK2" })]).message, /Wrong branch.*PIK2/);
  });

  it("checks the class a coach QR names", () => {
    const named = (over) => resolveCoachClass(COACH, KEDOYA, cls(over), TODAY);
    assert.equal(named().kind, "send");
    assert.match(named({ branchId: PIK }).message, /Wrong branch/);
    assert.match(named({ isCancelled: true }).message, /cancelled/);
    assert.match(named({ isCompleted: true }).message, /finished/);
    assert.equal(named({ classDate: "2026-12-27T00:00:00Z" }).kind, "choose");
  });
});

describe("member resolution", () => {
  const a = cls({ isSessionActive: true });
  const b = cls({ id: CLASS_B, isSessionActive: true });
  const resolve = (open, booked = []) => resolveMember("MC-1", KEDOYA, open, booked);

  it("uses only sessions open here and now", () => {
    const classes = [a, cls({ id: CLASS_B }), { ...b, branchId: PIK }, { ...b, isCompleted: true }];
    assert.deepEqual(openSessions(KEDOYA, classes, "07:10"), [a]);
    assert.deepEqual(openSessions(KEDOYA, classes, "08:00"), []);
  });

  it("sends the only open session", () => {
    assert.deepEqual(resolve([a]).request.fields, {
      scanValue: "MC-1",
      branchId: KEDOYA,
      classScheduleId: CLASS_A,
    });
  });

  it("uses the booking to pick between open sessions, and asks otherwise", () => {
    assert.equal(resolve([a, b], [CLASS_B]).request.fields.classScheduleId, CLASS_B);
    assert.equal(resolve([a, b], []).kind, "choose");
    assert.equal(resolve([a, b], [CLASS_A, CLASS_B]).kind, "choose");
  });

  it("explains that no session is open", () => {
    assert.match(resolve([]).message, /No class session is open/);
  });
});

describe("PT resolution", () => {
  const session = { id: CLASS_A, branchId: KEDOYA, branchName: "Kedoya" };
  const ann = { memberId: COACH, fullName: "Ann", isAttended: false };
  const ben = { memberId: OTHER_COACH, fullName: "Ben", isAttended: false };
  const resolve = (people, memberId, over = {}) =>
    resolvePt({ ...session, ...over }, people, memberId, KEDOYA);

  it("sends the participant the code names", () => {
    assert.deepEqual(resolve([ann, ben], ben.memberId).request.fields, {
      scanValue: ben.memberId,
      ptSessionId: CLASS_A,
    });
  });

  it("finds the participant when the code names only the session", () => {
    assert.equal(resolve([ann]).request.fields.scanValue, ann.memberId);
    assert.equal(resolve([ann, ben]).kind, "choose");
    assert.equal(resolve([{ ...ann, isAttended: true }, ben]).request.fields.scanValue, ben.memberId);
  });

  it("refuses with the reason", () => {
    assert.match(resolve([{ ...ann, isAttended: true }], ann.memberId).message, /already checked in/);
    assert.match(resolve([ann], ben.memberId).message, /not registered/);
    assert.match(resolve([ann], ann.memberId, { isCancelled: true }).message, /cancelled/);
    assert.match(resolve([ann], ann.memberId, { isCompleted: true }).message, /completed/);
    assert.match(resolve([ann], ann.memberId, { branchId: PIK }).message, /Wrong branch/);
  });
});

describe("scan requests", () => {
  it("explains what is missing before anything is sent", () => {
    const problem = (mode, fields) => scanRequestProblem({ mode, fields });
    const member = { scanValue: "MC-1", branchId: KEDOYA, classScheduleId: CLASS_A };
    assert.equal(problem("member", member), null);
    assert.match(problem("member", { ...member, branchId: "" }), /branch/i);
    assert.match(problem("member", { ...member, classScheduleId: "" }), /class schedule ID/);
    assert.equal(problem("coach", { scanValue: COACH, classScheduleId: CLASS_A }), null);
    assert.match(problem("coach", { scanValue: "x", classScheduleId: CLASS_A }), /coach ID/);
    assert.match(problem("pt", { scanValue: COACH, ptSessionId: "x" }), /PT session ID/);
  });
});

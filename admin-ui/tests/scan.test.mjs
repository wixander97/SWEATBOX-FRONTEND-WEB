import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { parseScan } from "../lib/scan/parse-scan.ts";
import { resolveScan, scanRequestProblem } from "../lib/scan/resolve-scan.ts";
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

  it("rejects malformed codes", () => {
    for (const raw of ["", "COACH|x", "COACH| |x", "MEMBER|", "PT|x", "{bad", "{}"]) {
      assert.equal(parseScan(raw).type, "invalid", raw);
    }
  });
});

describe("scan requests", () => {
  const station = { branchId: "kedoya", classScheduleId: CLASS_A };

  it("uses the station for a plain member code", () => {
    assert.deepEqual(resolveScan(parseScan("MC-1"), station).fields, {
      scanValue: "MC-1",
      branchId: "kedoya",
      classScheduleId: CLASS_A,
    });
  });

  it("prefers the branch and class in the member QR", () => {
    const qr = JSON.stringify({ memberCode: "MC-1", branchId: "pik", classScheduleId: CLASS_B });
    assert.deepEqual(resolveScan(parseScan(qr), station).fields, {
      scanValue: "MC-1",
      branchId: "pik",
      classScheduleId: CLASS_B,
    });
  });

  it("explains what is missing before anything is sent", () => {
    const problem = (mode, fields) => scanRequestProblem({ mode, fields });
    const member = { scanValue: "MC-1", branchId: "kedoya", classScheduleId: CLASS_A };
    assert.equal(problem("member", member), null);
    assert.match(problem("member", { ...member, branchId: "" }), /branch/i);
    assert.match(problem("member", { ...member, classScheduleId: "" }), /coach QR/);
    assert.equal(problem("coach", { scanValue: COACH, classScheduleId: CLASS_A }), null);
    assert.match(problem("coach", { scanValue: "x", classScheduleId: CLASS_A }), /coach ID/);
    assert.match(problem("pt", { scanValue: COACH, ptSessionId: "x" }), /PT session ID/);
  });
});

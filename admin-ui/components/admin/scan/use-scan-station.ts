"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { resolveCheckIn } from "@/lib/scan/check-in";
import { dispatchScan, failedOutcome, type ScanOutcome } from "@/lib/scan/dispatch";
import { parseScan, type CheckInIntent } from "@/lib/scan/parse-scan";
import type { Resolution, ScanOption } from "@/lib/scan/resolve-scan";
import { DuplicateGuard } from "@/lib/scan/scan-buffer";
import { timeNowInJakarta } from "@/lib/format";
import type { ScanResultState } from "./scan-result-panel";

/** How long a result stays up before the desk reads as ready again. */
const RESULT_SHOWN_MS = 4000;
const RECENT_LIMIT = 8;

const IDLE: ScanResultState = { type: "—", status: "idle", message: "", raw: null };

const RESULT_TYPE: Record<CheckInIntent["type"], string> = {
  coach: "Coach check-in",
  member: "Member check-in",
  pt: "PT check-in",
};

/** A scan that matched several classes or people, waiting for staff. */
export type PendingChoice = {
  key: string;
  type: string;
  who: string;
  question: string;
  options: ScanOption[];
};

export type RecentScan = {
  id: number;
  time: string;
  type: string;
  ok: boolean;
  message: string;
};

function describe(intent: CheckInIntent): string {
  return intent.type === "member" ? intent.memberCode : "";
}

/**
 * The check-in desk behind both scanner pages: one scan in, one result out.
 *
 * Scans are handled one at a time in the order they were read, so people can
 * keep scanning while an earlier one is still being answered.
 */
export function useScanStation() {
  const [branchId, setBranchId] = useState("");
  const [result, setResult] = useState<ScanResultState>(IDLE);
  const [pending, setPending] = useState(0);
  const [choices, setChoices] = useState<PendingChoice[]>([]);
  const [recent, setRecent] = useState<RecentScan[]>([]);

  const [guard] = useState(() => new DuplicateGuard());
  const queue = useRef<Promise<void>>(Promise.resolve());
  const mounted = useRef(true);
  const nextId = useRef(0);
  const readyTimer = useRef<ReturnType<typeof setTimeout>>(undefined);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      clearTimeout(readyTimer.current);
    };
  }, []);

  const show = useCallback((next: ScanResultState) => {
    clearTimeout(readyTimer.current);
    setResult(next);
  }, []);

  const finish = useCallback(
    (type: string, who: string, outcome: ScanOutcome) => {
      const message = who ? `${who}: ${outcome.message}` : outcome.message;
      show({ type, status: outcome.ok ? "success" : "failed", message, raw: outcome.raw });
      readyTimer.current = setTimeout(() => setResult(IDLE), RESULT_SHOWN_MS);
      const entry = {
        id: ++nextId.current,
        time: timeNowInJakarta(),
        type,
        ok: outcome.ok,
        message,
      };
      setRecent((list) => [entry, ...list].slice(0, RECENT_LIMIT));
    },
    [show]
  );

  const enqueue = useCallback(
    (key: string, type: string, who: string, resolve: () => Promise<Resolution>) => {
      setPending((n) => n + 1);
      queue.current = queue.current.then(async () => {
        // Leaving the page drops scans that have not been sent yet.
        if (!mounted.current) return;
        show({
          type,
          status: "loading",
          message: who ? `${who}: checking in…` : "Checking in…",
          raw: null,
        });
        try {
          const next = await resolve();
          if (next.kind === "refuse") {
            finish(type, who, { ok: false, message: next.message, raw: null });
          } else if (next.kind === "choose") {
            const choice = { key, type, who, question: next.question, options: next.options };
            setChoices((list) => [...list.filter((c) => c.key !== key), choice]);
            show(IDLE);
          } else {
            const outcome = await dispatchScan(next.request);
            finish(type, who, {
              ...outcome,
              message: next.detail ? `${outcome.message} (${next.detail})` : outcome.message,
            });
          }
        } catch (err) {
          finish(type, who, failedOutcome(err));
        }
        setPending((n) => n - 1);
      });
    },
    [finish, show]
  );

  /** Checks in whoever the code names, at the branch selected right now. */
  const checkIn = useCallback(
    (intent: CheckInIntent) =>
      enqueue(JSON.stringify(intent), RESULT_TYPE[intent.type], describe(intent), () =>
        resolveCheckIn(intent, branchId)
      ),
    [branchId, enqueue]
  );

  /** A code read by a scanner or camera. */
  const scan = useCallback(
    (raw: string) => {
      const value = raw.trim();
      if (guard.isDuplicate(value, Date.now())) return;
      const intent = parseScan(value);
      if (intent.type === "invalid") {
        finish("Invalid code", "", { ok: false, message: intent.reason, raw: value });
      } else {
        checkIn(intent);
      }
    },
    [checkIn, finish, guard]
  );

  const choose = useCallback(
    (choice: PendingChoice, option: ScanOption) => {
      setChoices((list) => list.filter((c) => c.key !== choice.key));
      enqueue(choice.key, choice.type, choice.who, async () => ({
        kind: "send",
        request: option.request,
        detail: option.label,
      }));
    },
    [enqueue]
  );

  const dismiss = useCallback((choice: PendingChoice) => {
    setChoices((list) => list.filter((c) => c.key !== choice.key));
  }, []);

  /** Reports a read that never became a code. */
  const reject = useCallback(
    (message: string) => finish("Invalid code", "", { ok: false, message, raw: null }),
    [finish]
  );

  return {
    branchId,
    setBranchId,
    result,
    pending,
    choices,
    recent,
    scan,
    checkIn,
    choose,
    dismiss,
    reject,
  };
}

export type ScanStation = ReturnType<typeof useScanStation>;

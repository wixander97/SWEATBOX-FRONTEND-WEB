"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { dispatchScan, type ManualMode } from "@/lib/scan/dispatch";
import { parseScan } from "@/lib/scan/parse-scan";
import { resolveScan, type ScanRequest, type ScanStation } from "@/lib/scan/resolve-scan";
import { DuplicateGuard } from "@/lib/scan/scan-buffer";
import type { ScanResultState } from "./scan-result-panel";

const IDLE: ScanResultState = { type: "—", status: "idle", message: "", raw: null };

const RESULT_TYPE: Record<ManualMode, string> = {
  coach: "Coach session",
  member: "Member check-in",
  pt: "PT session check-in",
};

/**
 * The check-in desk behind both scanner pages.
 *
 * Scans are sent one at a time in the order they were read, so a second member
 * can scan while the first is still being answered. `onRequest` fires as each
 * one is sent, letting a page show the values that actually went out.
 */
export function useScanStation(onRequest?: (request: ScanRequest) => void) {
  const [result, setResult] = useState<ScanResultState>(IDLE);
  const [pending, setPending] = useState(0);
  const [activeClassId, setActiveClassId] = useState("");

  // Read by queued work long after the render that queued it.
  const station = useRef<ScanStation>({ branchId: "", classScheduleId: "" });
  const queue = useRef<Promise<void>>(Promise.resolve());
  const [guard] = useState(() => new DuplicateGuard());
  const mounted = useRef(true);
  const notify = useRef(onRequest);

  useEffect(() => {
    notify.current = onRequest;
  }, [onRequest]);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const setStationBranch = useCallback((branchId: string) => {
    station.current.branchId = branchId;
  }, []);
  const setStationClass = useCallback((classScheduleId: string) => {
    station.current.classScheduleId = classScheduleId.trim();
    setActiveClassId(classScheduleId.trim());
  }, []);

  const enqueue = useCallback(
    (build: () => ScanRequest) => {
      setPending((n) => n + 1);
      queue.current = queue.current.then(async () => {
        // Leaving the page drops scans that have not been sent yet.
        if (!mounted.current) return;
        // Built only now: a coach scan ahead in the queue sets the class.
        const request = build();
        const type = RESULT_TYPE[request.mode];
        const who = request.mode === "member" ? `${request.fields.scanValue.trim()}: ` : "";
        notify.current?.(request);
        setResult({ type, status: "loading", message: `${who}Sending to SWEATBOX…`, raw: null });

        const outcome = await dispatchScan(request);
        if (outcome.ok && request.mode === "coach") {
          setStationClass(request.fields.classScheduleId ?? "");
        }
        setResult({
          type,
          status: outcome.ok ? "success" : "failed",
          message: `${who}${outcome.message}`,
          raw: outcome.raw,
        });
        setPending((n) => n - 1);
      });
    },
    [setStationClass]
  );

  /** A code read by a scanner or camera. */
  const scan = useCallback(
    (raw: string) => {
      const value = raw.trim();
      if (guard.isDuplicate(value, Date.now())) return;
      const intent = parseScan(value);
      if (intent.type === "invalid") {
        setResult({ type: "Invalid", status: "failed", message: intent.reason, raw: value });
        return;
      }
      enqueue(() => resolveScan(intent, station.current));
    },
    [enqueue, guard]
  );

  /** Values typed in by staff, sent exactly as entered. */
  const send = useCallback(
    (request: ScanRequest) => enqueue(() => request),
    [enqueue]
  );

  const fail = useCallback((message: string) => {
    setResult({ type: "Invalid", status: "failed", message, raw: null });
  }, []);

  const reset = useCallback(() => {
    guard.reset();
    setStationClass("");
    setResult(IDLE);
  }, [guard, setStationClass]);

  return {
    result,
    busy: pending > 0,
    pending,
    activeClassId,
    scan,
    send,
    fail,
    reset,
    setStationBranch,
    setStationClass,
  };
}

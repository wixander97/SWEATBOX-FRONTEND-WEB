"use client";

import { useCallback, useRef, useState, type FormEvent } from "react";
import type { ManualMode } from "@/lib/scan/dispatch";
import { scanRequestProblem, type ScanRequest } from "@/lib/scan/resolve-scan";
import { BranchSelect } from "./branch-select";
import { ScanResultPanel } from "./scan-result-panel";
import { useHidScanner } from "./use-hid-scanner";
import { useScanStation } from "./use-scan-station";

type DisplayType = "Coach" | "Member" | "PT" | "Invalid";

function typeForMode(mode: ManualMode): DisplayType {
  return mode === "coach" ? "Coach" : mode === "pt" ? "PT" : "Member";
}

type ScanFields = {
  scanValue: string;
  classScheduleId: string;
  ptSessionId: string;
};

const EMPTY_FIELDS: ScanFields = { scanValue: "", classScheduleId: "", ptSessionId: "" };

export function ScanBarcodeView() {
  const [mode, setMode] = useState<ManualMode>("member");
  const [fields, setFields] = useState<ScanFields>(EMPTY_FIELDS);
  const [branchId, setBranchId] = useState("");
  const { scanValue, classScheduleId, ptSessionId } = fields;

  // Show what each scan sent, so the form always matches the result beside it.
  const showRequest = useCallback((request: ScanRequest) => {
    setMode(request.mode);
    setFields((f) => ({
      scanValue: request.fields.scanValue,
      classScheduleId: request.fields.classScheduleId ?? f.classScheduleId,
      ptSessionId: request.fields.ptSessionId ?? f.ptSessionId,
    }));
    if (request.fields.branchId) setBranchId(request.fields.branchId);
  }, []);

  const {
    result,
    busy,
    pending,
    scan,
    send,
    fail,
    reset,
    setStationBranch,
    setStationClass,
  } = useScanStation(showRequest);

  // With a field focused, the scanner types into it as well. The values from
  // just before the burst are put back once it turns out to be a scan.
  const beforeScan = useRef({ fields: EMPTY_FIELDS, classTyped: false });
  // Whether staff changed the class by hand. Only that, or an accepted coach
  // scan, moves the desk to another class — not a value a scan merely showed.
  const classTyped = useRef(false);
  const armed = useHidScanner({
    onStart: () => {
      beforeScan.current = { fields, classTyped: classTyped.current };
    },
    onScan: (raw) => {
      const before = beforeScan.current;
      setFields(before.fields);
      if (before.classTyped) setStationClass(before.fields.classScheduleId);
      classTyped.current = false;
      scan(raw);
    },
    onIncomplete: () =>
      fail("The scan ended without Enter. Set the scanner to send Enter after each code, then scan again."),
  });

  const handleBranchChange = useCallback(
    (next: string) => {
      setBranchId(next);
      setStationBranch(next);
    },
    [setStationBranch]
  );

  const request: ScanRequest = {
    mode,
    fields: { scanValue, classScheduleId, branchId, ptSessionId },
  };

  function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    const problem = scanRequestProblem(request);
    if (problem) fail(problem);
    else send(request);
  }

  function handleClear() {
    setFields(EMPTY_FIELDS);
    classTyped.current = false;
    reset();
  }

  const displayTypeShown: DisplayType =
    result.type === "Invalid" ? "Invalid" : typeForMode(mode);

  const sendDisabled =
    busy ||
    !scanValue.trim() ||
    (mode === "pt"
      ? !ptSessionId.trim()
      : !classScheduleId.trim() || (mode === "member" && !branchId));

  // Banner copy reflects current scan/dispatch state.
  const bannerDot = !armed
    ? "bg-red-500"
    : result.status === "loading"
      ? "bg-sweat animate-pulse"
      : result.status === "failed"
        ? "bg-red-500"
        : "bg-green-500";
  const bannerTitle = !armed
    ? "Scanner not listening"
    : result.status === "loading"
      ? pending > 1
        ? `Processing scan… (${pending - 1} waiting)`
        : "Processing scan…"
      : result.status === "failed"
        ? "Scan failed"
        : result.status === "success"
          ? "Check-in accepted"
          : "Ready to receive a scan";
  const bannerHint = !armed
    ? "Click anywhere on this page so scans arrive here."
    : result.status === "idle"
      ? "Point the QR scanner at the code — it is sent automatically. Or fill in the fields, then click Send scan."
      : result.message;

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-bold font-display uppercase">Barcode Scanner</h1>
        <p className="text-sm text-muted mt-1">
          Point the QR scanner at a member / coach / PT session code. Each scan is
          sent as soon as it is read. For manual input, type directly into the
          fields and click &quot;Send scan&quot;.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="bg-card rounded-xl border border-border p-5 space-y-4">
          <form onSubmit={handleSubmit} className="space-y-4">
            {/* Scanner status banner — not an editable field. Explains to the
                operator that the page is listening for a HID scan. */}
            <div data-help-target="scan-status" role="status" className="flex items-center gap-3 rounded-lg border border-dashed border-border bg-sidebar px-4 py-3">
              <span
                className={`inline-block h-2.5 w-2.5 rounded-full ${bannerDot}`}
                aria-hidden
              />
              <div className="min-w-0">
                <p className="text-sm font-bold text-fg">{bannerTitle}</p>
                <p className="text-xs text-muted">{bannerHint}</p>
              </div>
            </div>

            {/* Coach / Member / PT toggle — reflects the auto-detected mode and
                is still manually switchable. Authoritative for the dispatch. */}
            <div>
              <span className="text-muted text-xs uppercase font-bold">Mode</span>
              <div className="mt-1 inline-flex rounded-lg border border-border overflow-hidden">
                <button
                  type="button"
                  onClick={() => setMode("coach")}
                  className={`px-4 py-2 text-sm font-bold transition ${mode === "coach"
                    ? "bg-sweat text-black"
                    : "bg-sidebar text-muted hover:text-fg"
                    }`}
                >
                  Coach
                </button>
                <button
                  type="button"
                  onClick={() => setMode("member")}
                  className={`px-4 py-2 text-sm font-bold transition ${mode === "member"
                    ? "bg-sweat text-black"
                    : "bg-sidebar text-muted hover:text-fg"
                    }`}
                >
                  Member
                </button>
                <button
                  type="button"
                  onClick={() => setMode("pt")}
                  className={`px-4 py-2 text-sm font-bold transition ${mode === "pt"
                    ? "bg-sweat text-black"
                    : "bg-sidebar text-muted hover:text-fg"
                    }`}
                >
                  PT
                </button>
              </div>
            </div>

            {/* Type — reflects the detected/mode (authoritative). */}
            <div>
              <span className="text-muted text-xs uppercase font-bold">
                Type
              </span>
              <p className="mt-1 w-full bg-sidebar border border-border rounded-lg px-3 py-2 text-fg font-mono text-sm">
                {displayTypeShown}
              </p>
            </div>

            {/* Editable scan-value column — auto-filled by scan, manual-typable. */}
            <div>
              <span className="text-muted text-xs uppercase font-bold">
                {mode === "coach" ? "Coach ID" : mode === "pt" ? "Member ID" : "Member code"}
              </span>
              <input
                value={scanValue}
                onChange={(e) => setFields((f) => ({ ...f, scanValue: e.target.value }))}
                autoComplete="off"
                aria-label="Scan value"
                className="mt-1 w-full bg-sidebar border border-border rounded-lg px-3 py-2 text-fg font-mono text-sm focus:outline-none focus:border-sweat"
              />
            </div>

            {/* Class schedule ID — editable (Coach / Member only). */}
            {mode !== "pt" && (
              <div>
                <span className="text-muted text-xs uppercase font-bold">
                  Class schedule ID
                </span>
                <input
                  value={classScheduleId}
                  onChange={(e) => {
                    setFields((f) => ({ ...f, classScheduleId: e.target.value }));
                    classTyped.current = true;
                  }}
                  autoComplete="off"
                  aria-label="Class schedule ID"
                  className="mt-1 w-full bg-sidebar border border-border rounded-lg px-3 py-2 text-fg font-mono text-sm focus:outline-none focus:border-sweat"
                />
              </div>
            )}

            {/* PT session ID — editable (PT mode only). */}
            {mode === "pt" && (
              <div>
                <span className="text-muted text-xs uppercase font-bold">
                  PT session ID
                </span>
                <input
                  value={ptSessionId}
                  onChange={(e) => setFields((f) => ({ ...f, ptSessionId: e.target.value }))}
                  autoComplete="off"
                  aria-label="PT session ID"
                  className="mt-1 w-full bg-sidebar border border-border rounded-lg px-3 py-2 text-fg font-mono text-sm focus:outline-none focus:border-sweat"
                />
              </div>
            )}

            {/* Branch — used by Member mode only, but kept mounted so changing
                mode does not reload it and reset the choice. */}
            <div className={mode === "member" ? undefined : "hidden"}>
              <span className="text-muted text-xs uppercase font-bold">Branch</span>
              <div className="mt-1">
                <BranchSelect value={branchId} onChange={handleBranchChange} />
              </div>
            </div>

            <div className="flex gap-2">
              <button
                type="submit"
                disabled={sendDisabled}
                className="flex-1 bg-sweat text-black py-2 rounded-lg text-sm font-bold hover:bg-yellow-400 transition disabled:opacity-50"
              >
                {busy ? "Sending…" : "Send scan"}
              </button>
              <button
                type="button"
                onClick={handleClear}
                className="px-4 py-2 rounded-lg text-sm border border-border text-fg-soft hover:text-fg"
              >
                Clear
              </button>
            </div>
          </form>
        </div>

        <div className="bg-card rounded-xl border border-border p-5">
          <h2 className="text-sm uppercase font-bold text-muted mb-4">Last scan</h2>
          <ScanResultPanel result={result} />
        </div>
      </div>
    </div>
  );
}
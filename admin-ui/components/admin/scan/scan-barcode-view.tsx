"use client";

import { useRef, useState, type FormEvent } from "react";
import type { ManualMode } from "@/lib/scan/dispatch";
import type { CheckInIntent } from "@/lib/scan/parse-scan";
import { ScanOutcomes, ScanStatus } from "./scan-desk";
import { useHidScanner } from "./use-hid-scanner";
import { useScanStation } from "./use-scan-station";

type ManualFields = {
  /** Coach ID, member code or PT session ID, depending on the mode. */
  code: string;
  /** Class schedule ID, or the member ID in PT mode. Always optional. */
  extra: string;
};

const EMPTY: ManualFields = { code: "", extra: "" };

const MODES: { id: ManualMode; label: string; code: string; extra: string }[] = [
  { id: "coach", label: "Coach", code: "Coach ID", extra: "Class schedule ID" },
  { id: "member", label: "Member", code: "Member code", extra: "Class schedule ID" },
  { id: "pt", label: "PT", code: "PT session ID", extra: "Member ID" },
];

function manualIntent(mode: ManualMode, fields: ManualFields): CheckInIntent {
  const code = fields.code.trim();
  const extra = fields.extra.trim() || undefined;
  if (mode === "coach") return { type: "coach", coachId: code, classScheduleId: extra };
  if (mode === "pt") return { type: "pt", ptSessionId: code, memberId: extra };
  return { type: "member", memberCode: code, classScheduleId: extra };
}

const INPUT =
  "mt-1 w-full bg-sidebar border border-border rounded-lg px-3 py-2 text-fg font-mono text-sm focus:outline-none focus:border-sweat";

export function ScanBarcodeView() {
  const station = useScanStation();
  const [mode, setMode] = useState<ManualMode>("member");
  const [fields, setFields] = useState<ManualFields>(EMPTY);
  const labels = MODES.find((m) => m.id === mode) ?? MODES[1];

  // With a field focused, the scanner types into it as well. What was there
  // just before the burst is put back once it turns out to be a scan.
  const beforeScan = useRef(EMPTY);
  const armed = useHidScanner({
    onStart: () => {
      beforeScan.current = fields;
    },
    onScan: (raw) => {
      setFields(beforeScan.current);
      station.scan(raw);
    },
    onIncomplete: () =>
      station.reject(
        "The scan ended without Enter. Set the scanner to send Enter after each code, then scan again."
      ),
  });

  function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!fields.code.trim()) return;
    station.checkIn(manualIntent(mode, fields));
    setFields(EMPTY);
  }

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-bold font-display uppercase">Barcode Scanner</h1>
        <p className="text-sm text-muted mt-1">
          Scan a coach, member or PT session code once. The class is found and the
          check-in is sent automatically.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-start">
        <div className="bg-card rounded-xl border border-border p-5 space-y-4">
          <ScanStatus
            station={station}
            notListening={armed ? null : "Click anywhere on this page so scans arrive here."}
          />

          <details data-help-target="scan-manual" className="border-t border-border pt-4">
            <summary className="cursor-pointer text-sm font-bold text-fg-soft hover:text-fg">
              Enter a code by hand
            </summary>
            <form onSubmit={handleSubmit} className="space-y-4 mt-4">
              <div className="inline-flex rounded-lg border border-border overflow-hidden">
                {MODES.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    aria-pressed={mode === m.id}
                    onClick={() => {
                      setMode(m.id);
                      setFields(EMPTY);
                    }}
                    className={`px-4 py-2 text-sm font-bold transition ${
                      mode === m.id ? "bg-sweat text-black" : "bg-sidebar text-muted hover:text-fg"
                    }`}
                  >
                    {m.label}
                  </button>
                ))}
              </div>
              <label className="block">
                <span className="text-muted text-xs uppercase font-bold">{labels.code}</span>
                <input
                  value={fields.code}
                  onChange={(e) => setFields((f) => ({ ...f, code: e.target.value }))}
                  autoComplete="off"
                  className={INPUT}
                />
              </label>
              <label className="block">
                <span className="text-muted text-xs uppercase font-bold">
                  {labels.extra} (optional)
                </span>
                <input
                  value={fields.extra}
                  onChange={(e) => setFields((f) => ({ ...f, extra: e.target.value }))}
                  autoComplete="off"
                  className={INPUT}
                />
              </label>
              <button
                type="submit"
                disabled={!fields.code.trim()}
                className="w-full bg-sweat text-black py-2 rounded-lg text-sm font-bold hover:bg-yellow-400 transition disabled:opacity-50"
              >
                Check in
              </button>
            </form>
          </details>
        </div>

        <ScanOutcomes station={station} />
      </div>
    </div>
  );
}

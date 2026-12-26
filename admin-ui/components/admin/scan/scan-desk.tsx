"use client";

import { BranchSelect } from "./branch-select";
import { ScanResultPanel } from "./scan-result-panel";
import type { ScanStation } from "./use-scan-station";

/** Live status of the desk, plus its branch. Shown on both scanner pages. */
export function ScanStatus({
  station,
  notListening,
}: {
  station: ScanStation;
  /** Why scans cannot be heard right now, if they cannot. */
  notListening?: string | null;
}) {
  const { result, pending, choices, branchId, setBranchId } = station;

  let dot = "bg-green-500";
  let title = "Ready to scan";
  let hint = "Scan a coach, member or PT code. One scan is all it takes.";
  if (notListening) {
    dot = "bg-red-500";
    title = "Scanner not listening";
    hint = notListening;
  } else if (result.status === "loading") {
    dot = "bg-sweat animate-pulse";
    title = pending > 1 ? `Checking in… (${pending - 1} waiting)` : "Checking in…";
    hint = result.message;
  } else if (result.status === "failed") {
    dot = "bg-red-500";
    title = "Not checked in";
    hint = result.message;
  } else if (result.status === "success") {
    title = "Check-in accepted";
    hint = result.message;
  } else if (choices.length > 0) {
    dot = "bg-sweat";
    title = "Needs a choice";
    hint = "A scan matched more than one option. Nothing is recorded until you pick one.";
  }

  return (
    <>
      <div
        data-help-target="scan-status"
        role="status"
        className="flex items-center gap-3 rounded-lg border border-dashed border-border bg-sidebar px-4 py-3"
      >
        <span className={`inline-block h-2.5 w-2.5 shrink-0 rounded-full ${dot}`} aria-hidden />
        <div className="min-w-0">
          <p className="text-sm font-bold text-fg">{title}</p>
          <p className="text-xs text-muted">{hint}</p>
        </div>
      </div>
      <div>
        <span className="text-muted text-xs uppercase font-bold">Branch</span>
        <div className="mt-1">
          <BranchSelect value={branchId} onChange={setBranchId} />
        </div>
      </div>
    </>
  );
}

/** Open questions, the last result and the scans before it. */
export function ScanOutcomes({ station }: { station: ScanStation }) {
  const { result, choices, recent, choose, dismiss } = station;

  return (
    <div className="space-y-4">
      {choices.map((choice) => (
        <section
          key={choice.key}
          aria-label="Choose for this scan"
          className="bg-card rounded-xl border border-sweat p-5 space-y-3"
        >
          <div>
            <h2 className="text-sm uppercase font-bold text-muted">
              {choice.who ? `${choice.type} — ${choice.who}` : choice.type}
            </h2>
            <p className="text-sm text-fg mt-1">{choice.question}</p>
          </div>
          <div className="flex flex-col gap-2">
            {choice.options.map((option) => (
              <button
                key={option.id}
                type="button"
                onClick={() => choose(choice, option)}
                className="w-full text-left bg-sidebar border border-border rounded-lg px-4 py-2 text-sm font-bold text-fg hover:border-sweat transition"
              >
                {option.label}
              </button>
            ))}
            <button
              type="button"
              onClick={() => dismiss(choice)}
              className="self-start px-2 py-1 text-xs text-muted hover:text-fg"
            >
              Skip, do not check in
            </button>
          </div>
        </section>
      ))}

      <div className="bg-card rounded-xl border border-border p-5">
        <h2 className="text-sm uppercase font-bold text-muted mb-4">Last scan</h2>
        <ScanResultPanel result={result} />
      </div>

      {recent.length > 0 && (
        <div className="bg-card rounded-xl border border-border p-5">
          <h2 className="text-sm uppercase font-bold text-muted mb-3">Recent scans</h2>
          <ul className="space-y-2">
            {recent.map((entry) => (
              <li key={entry.id} className="flex gap-3 text-sm">
                <span className="font-mono text-xs text-muted pt-0.5">{entry.time}</span>
                <span className={`font-bold ${entry.ok ? "text-success" : "text-danger"}`}>
                  {entry.ok ? "OK" : "Failed"}
                </span>
                <span className="text-fg-soft break-words min-w-0">{entry.message}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

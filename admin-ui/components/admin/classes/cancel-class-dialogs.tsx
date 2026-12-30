"use client";

import { useCallback, useState, type FormEvent } from "react";

import { useLoad } from "@/components/admin/staff-leaves/leave-shared";
import { Field, FormError, InfoNote, inputClass } from "@/components/ui/field";
import { Modal, SecondaryButton, SubmitButton } from "@/components/ui/modal";
import { branchLabel, type Branch } from "@/lib/api/branches";
import {
  cancelClassDay,
  cancelClassSchedule,
  deleteClassSchedule,
  listClassSchedulesInRange,
  type ApiClass,
  type CancelClassResult,
  type CancelDayResult,
} from "@/lib/api/classes";
import { ApiError, errorMessageOf } from "@/lib/api/http";
import {
  cancellationSummary,
  formatClassDate,
  formatTimeRange,
  isClosedClass,
  weekdayName,
} from "@/lib/classes/schedule";
import { todayInJakarta } from "@/lib/format";

function classLine(cls: ApiClass): string {
  return `${cls.className}, ${weekdayName(cls.classDate)} ${formatClassDate(cls.classDate)}, ${formatTimeRange(cls.startTime, cls.endTime)}`;
}

function CancellationResult({ result }: { result: CancelClassResult }) {
  // An older API answers with a message only; then there are no counts to show.
  const text =
    result.bookingsCancelled == null
      ? result.message || "Class cancelled."
      : cancellationSummary(result);
  return (
    <p
      role="status"
      className="text-sm text-success bg-green-500/10 border border-green-500/30 px-3 py-2 rounded"
    >
      <i className="fas fa-check mr-2" aria-hidden />
      {text}
    </p>
  );
}

function ReasonInput({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  return (
    <Field
      label="Reason"
      htmlFor="cancel-reason"
      required
      hint="Shown on the class and to members who booked it."
    >
      <textarea
        id="cancel-reason"
        rows={2}
        maxLength={500}
        required
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder="e.g. Coach is ill"
        className={inputClass()}
      />
    </Field>
  );
}

/** Cancel one class: it stays on record, bookings are closed, credits return. */
export function CancelClassDialog({
  cls,
  onClose,
  onCancelled,
}: {
  cls: ApiClass;
  onClose: () => void;
  onCancelled: () => void;
}) {
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<CancelClassResult | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    if (!reason.trim()) {
      setError("Enter a reason.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      setResult((await cancelClassSchedule(cls.id, reason.trim())) ?? {});
      onCancelled();
    } catch (err) {
      setError(errorMessageOf(err, "Failed to cancel class"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      open
      onClose={onClose}
      busy={busy}
      title={result ? "Class Cancelled" : "Cancel Class"}
      subtitle={classLine(cls)}
    >
      {result ? (
        <div className="space-y-4">
          <CancellationResult result={result} />
          <SecondaryButton onClick={onClose} className="w-full">
            Close
          </SecondaryButton>
        </div>
      ) : (
        <form onSubmit={submit} className="space-y-4">
          <InfoNote>
            This cancels only this class on {formatClassDate(cls.classDate)}.
            {cls.seriesId ? " The other classes in the recurring schedule carry on." : ""}{" "}
            Bookings are cancelled but kept as history, and members get their credits back.
          </InfoNote>
          <ReasonInput value={reason} onChange={setReason} />
          <FormError message={error} />
          <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-3">
            <SecondaryButton onClick={onClose} disabled={busy}>
              Keep class
            </SecondaryButton>
            <SubmitButton submitting={busy}>Cancel this class</SubmitButton>
          </div>
        </form>
      )}
    </Modal>
  );
}

/**
 * Delete a class created by mistake. The server refuses once there is any
 * booking or attendance history; the way forward is then to cancel it.
 */
export function DeleteClassDialog({
  cls,
  onClose,
  onDeleted,
  onCancelInstead,
}: {
  cls: ApiClass;
  onClose: () => void;
  onDeleted: () => void;
  onCancelInstead: (cls: ApiClass) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [refused, setRefused] = useState(false);

  async function confirm() {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await deleteClassSchedule(cls.id);
      onDeleted();
      onClose();
    } catch (err) {
      setError(errorMessageOf(err, "Failed to delete class"));
      setRefused(err instanceof ApiError && err.status === 400);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal open onClose={onClose} busy={busy} title="Delete Class" subtitle={classLine(cls)}>
      <div className="space-y-4">
        <p className="text-sm text-fg-soft">
          Delete is for a class created by mistake: it disappears completely and cannot be
          restored. If the class will not take place, cancel it instead so members are kept
          informed and get their credits back.
        </p>
        <FormError message={error} />
        <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-3">
          <SecondaryButton onClick={onClose} disabled={busy}>
            Keep class
          </SecondaryButton>
          {refused && !isClosedClass(cls) ? (
            <SubmitButton type="button" onClick={() => onCancelInstead(cls)}>
              Cancel this class instead
            </SubmitButton>
          ) : refused ? null : (
            <button
              type="button"
              onClick={() => void confirm()}
              disabled={busy}
              className="bg-red-600 hover:bg-red-500 text-white px-5 py-3 rounded-lg font-bold transition disabled:opacity-60"
            >
              {busy ? "Deleting…" : "Delete permanently"}
            </button>
          )}
        </div>
      </div>
    </Modal>
  );
}

/** Gym holiday: cancel every class on one day, at one branch or all of them. */
export function CancelDayDialog({
  initialDate,
  initialBranchId,
  branches,
  onClose,
  onCancelled,
}: {
  initialDate: string;
  initialBranchId: string;
  branches: Branch[];
  onClose: () => void;
  onCancelled: () => void;
}) {
  const today = todayInJakarta();
  const [date, setDate] = useState(initialDate < today ? today : initialDate);
  const [branchId, setBranchId] = useState(initialBranchId);
  const [reason, setReason] = useState("");
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<CancelDayResult | null>(null);

  const loadAffected = useCallback(
    async () =>
      (await listClassSchedulesInRange({ start: date, end: date }, { branchId })).filter(
        (c) => !isClosedClass(c) && (!branchId || c.branchId === branchId)
      ).length,
    [date, branchId]
  );
  const affected = useLoad(loadAffected, "Failed to count the classes on that day");
  const branch = branches.find((b) => b.id === branchId);
  const scope = `${weekdayName(date)} ${formatClassDate(date)} at ${branch ? branchLabel(branch) : "all branches"}`;

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    if (!date || date < today) {
      setError("Choose today or a later date.");
      return;
    }
    if (!reason.trim()) {
      setError("Enter a reason.");
      return;
    }
    setError("");
    if (!confirming) {
      setConfirming(true);
      return;
    }
    setBusy(true);
    try {
      setResult(
        await cancelClassDay({ date, branchId: branchId || undefined, reason: reason.trim() })
      );
      onCancelled();
    } catch (err) {
      setError(errorMessageOf(err, "Failed to cancel the classes"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      open
      onClose={onClose}
      busy={busy}
      title={result ? "Classes Cancelled" : "Cancel All Classes on a Day"}
      subtitle={result ? scope : "For a gym holiday or closure"}
    >
      {result ? (
        <div className="space-y-4">
          <p className="text-sm text-fg">
            {result.classesCancelled} {result.classesCancelled === 1 ? "class" : "classes"}{" "}
            cancelled.
          </p>
          <CancellationResult result={result} />
          {(result.skipped ?? []).length > 0 && (
            <div className="text-sm text-warning bg-yellow-500/10 border border-yellow-500/30 px-3 py-2 rounded">
              <p className="font-bold">Not cancelled</p>
              <ul className="list-disc pl-5">
                {(result.skipped ?? []).map((s) => (
                  <li key={s.id}>
                    {s.className}: {s.reason}
                  </li>
                ))}
              </ul>
            </div>
          )}
          <SecondaryButton onClick={onClose} className="w-full">
            Close
          </SecondaryButton>
        </div>
      ) : (
        <form onSubmit={submit} className="space-y-4">
          {confirming ? (
            <div
              role="alert"
              className="text-sm text-warning bg-yellow-500/10 border border-yellow-500/30 px-3 py-3 rounded space-y-1"
            >
              <p className="font-bold">
                Cancel{" "}
                {affected.data == null || affected.loading
                  ? "every open class"
                  : `${affected.data} open ${affected.data === 1 ? "class" : "classes"}`}{" "}
                on {scope}?
              </p>
              <p>
                Bookings are cancelled but kept as history, and members get their credits back.
                Recurring schedules carry on afterwards. This cannot be undone in one step.
              </p>
              <p>Reason: {reason.trim()}</p>
            </div>
          ) : (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <Field label="Date" htmlFor="cancel-day-date" required>
                  <input
                    id="cancel-day-date"
                    type="date"
                    required
                    min={today}
                    value={date}
                    onChange={(e) => setDate(e.target.value)}
                    className={`[color-scheme:dark] ${inputClass()}`}
                  />
                </Field>
                <Field label="Branch" htmlFor="cancel-day-branch">
                  <select
                    id="cancel-day-branch"
                    value={branchId}
                    onChange={(e) => setBranchId(e.target.value)}
                    className={inputClass()}
                  >
                    <option value="">All branches</option>
                    {branches.map((b) => (
                      <option key={b.id} value={b.id}>
                        {branchLabel(b)}
                      </option>
                    ))}
                  </select>
                </Field>
              </div>
              <p className="text-xs text-muted" aria-live="polite">
                {affected.loading
                  ? "Counting classes…"
                  : (affected.error ??
                    `${affected.data ?? 0} open ${affected.data === 1 ? "class" : "classes"} on this day.`)}
              </p>
              <ReasonInput value={reason} onChange={setReason} />
            </>
          )}
          <FormError message={error} />
          <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-3">
            <SecondaryButton
              onClick={() => (confirming ? setConfirming(false) : onClose())}
              disabled={busy}
            >
              {confirming ? "Back" : "Keep classes"}
            </SecondaryButton>
            <SubmitButton submitting={busy}>
              {confirming ? "Yes, cancel them all" : "Continue"}
            </SubmitButton>
          </div>
        </form>
      )}
    </Modal>
  );
}

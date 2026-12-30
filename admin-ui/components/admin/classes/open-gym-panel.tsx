"use client";

import { useMemo, useState } from "react";

import { SELECT_CLASS, useLoad } from "@/components/admin/staff-leaves/leave-shared";
import { Badge } from "@/components/ui/badge";
import { FormError } from "@/components/ui/field";
import { ConfirmDialog } from "@/components/ui/modal";
import { useToast } from "@/components/ui/toast";
import { useRole } from "@/contexts/role-context";
import { branchLabel, type Branch } from "@/lib/api/branches";
import {
  deleteClassSeries,
  listOpenGymSeries,
  setClassSeriesActive,
  type ClassSeries,
} from "@/lib/api/classes";
import { errorMessageOf } from "@/lib/api/http";
import { groupSlots, runsOn } from "@/lib/classes/open-gym";
import { WEEKDAY_NAMES, formatClassDate, formatTimeRange } from "@/lib/classes/schedule";
import { OpenGymForm } from "./open-gym-form";

// Every branch, so the overlap check sees the slots the filter hides.
const loadSlots = () => listOpenGymSeries();

function runsText(slot: ClassSeries): string {
  const from = `From ${formatClassDate(slot.startDate)}`;
  return slot.noEndDate || !slot.endDate
    ? `${from}, no end date`
    : `${from} until ${formatClassDate(slot.endDate)}`;
}

type Confirming = { action: "activate" | "deactivate" | "remove"; slot: ClassSeries };

/** Recurring Open Gym slots by weekday and branch. */
export function OpenGymPanel({
  coaches,
  branches,
}: {
  coaches: Array<{ id: string; name: string }>;
  branches: Branch[];
}) {
  const toast = useToast();
  const { can } = useRole();
  const canWrite = can("class.write");
  const canRemove = can("class.delete");
  const { data, error, loading, reload } = useLoad(loadSlots, "Failed to load Open Gym slots");
  const [branchId, setBranchId] = useState("");
  /** "new", the slot being edited, or null while the form is closed. */
  const [form, setForm] = useState<"new" | ClassSeries | null>(null);
  const [confirming, setConfirming] = useState<Confirming | null>(null);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState("");

  const groups = useMemo(
    () => groupSlots((data ?? []).filter((s) => !branchId || s.branchId === branchId)),
    [data, branchId]
  );

  function ask(action: Confirming["action"], slot: ClassSeries) {
    setActionError("");
    setConfirming({ action, slot });
  }

  async function runConfirmed() {
    if (!confirming || busy) return;
    const { action, slot } = confirming;
    setBusy(true);
    setActionError("");
    try {
      const result =
        action === "remove"
          ? await deleteClassSeries(slot.id)
          : await setClassSeriesActive(slot.id, action === "activate");
      toast.success("Open Gym updated.", result?.message);
      setConfirming(null);
      reload();
    } catch (err) {
      setActionError(errorMessageOf(err, "The change could not be saved."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="bg-card rounded-xl border border-border overflow-hidden">
      <div className="p-4 sm:p-6 border-b border-border flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-base font-bold font-display uppercase text-fg">
            Open Gym Schedule
          </h3>
          <p className="text-xs text-muted">
            Each slot repeats weekly and is booked on its own, with its own capacity.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Branch"
            value={branchId}
            onChange={(e) => setBranchId(e.target.value)}
            className={SELECT_CLASS}
          >
            <option value="">All branches</option>
            {branches.map((b) => (
              <option key={b.id} value={b.id}>
                {branchLabel(b)}
              </option>
            ))}
          </select>
          {canWrite && (
            <button
              type="button"
              onClick={() => setForm("new")}
              // The overlap check needs the saved slots.
              disabled={!data}
              data-help-target="open-gym-add"
              className="bg-sweat text-black px-4 py-2 rounded-lg text-sm font-bold hover:bg-yellow-400 transition flex items-center gap-2 disabled:opacity-60"
            >
              <i className="fas fa-plus" aria-hidden />
              Add Open Gym Slots
            </button>
          )}
        </div>
      </div>

      <div className={`p-4 sm:p-6 space-y-6 transition ${loading && data ? "opacity-60" : ""}`}>
        {error ? (
          <div className="py-8 text-center space-y-3">
            <p role="alert" className="text-sm text-danger">
              {error}
            </p>
            <button
              type="button"
              onClick={reload}
              className="text-xs text-fg bg-fg/5 hover:bg-fg/10 border border-border px-4 py-2 rounded-lg"
            >
              Try again
            </button>
          </div>
        ) : !data ? (
          <p role="status" className="py-8 text-center text-sm text-muted">
            <i className="fas fa-circle-notch fa-spin text-accent-ink mr-2" aria-hidden />
            Loading…
          </p>
        ) : groups.length === 0 ? (
          <p className="py-8 text-center text-sm text-muted">
            No Open Gym slots yet.
            {canWrite ? " Add them once and they repeat every week." : ""}
          </p>
        ) : (
          groups.map((group) => (
            <section key={group.day} aria-label={WEEKDAY_NAMES[group.day]}>
              <h4 className="text-sm font-bold uppercase text-fg mb-2">
                {WEEKDAY_NAMES[group.day]}
              </h4>
              <div className="space-y-3">
                {group.branches.map((branch) => (
                  <div key={branch.branchId}>
                    <p className="text-xs font-bold text-muted mb-1">{branch.branchName}</p>
                    <ul className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-2">
                      {branch.slots.map((slot) => {
                        const label = `${WEEKDAY_NAMES[group.day]} ${formatTimeRange(slot.startTime, slot.endTime)} at ${branch.branchName}`;
                        return (
                          <li
                            key={slot.id}
                            className="bg-sidebar border border-border rounded-lg p-3 text-xs text-muted"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-sm font-bold text-fg">
                                {formatTimeRange(slot.startTime, slot.endTime)}
                              </span>
                              <Badge tone={slot.isActive ? "success" : "neutral"}>
                                {slot.isActive ? "Active" : "Inactive"}
                              </Badge>
                            </div>
                            <p className="mt-1 text-fg-soft">{slot.className}</p>
                            <p>
                              {[slot.roomName, slot.coachName].filter(Boolean).join(" · ")}
                            </p>
                            <p>Capacity {slot.capacity}</p>
                            <p>{runsText(slot)}</p>
                            {(canWrite || canRemove) && (
                              <div className="mt-2 flex gap-3">
                                {canWrite && slot.isActive && (
                                  <button
                                    type="button"
                                    onClick={() => setForm(slot)}
                                    aria-label={`Edit ${label}`}
                                    className="text-fg hover:text-accent-ink"
                                  >
                                    Edit
                                  </button>
                                )}
                                {canWrite && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      ask(slot.isActive ? "deactivate" : "activate", slot)
                                    }
                                    aria-label={`${slot.isActive ? "Deactivate" : "Activate"} ${label}`}
                                    className="text-warning"
                                  >
                                    {slot.isActive ? "Deactivate" : "Activate"}
                                  </button>
                                )}
                                {canRemove && (
                                  <button
                                    type="button"
                                    onClick={() => ask("remove", slot)}
                                    aria-label={`Remove ${label}`}
                                    className="text-danger"
                                  >
                                    Remove
                                  </button>
                                )}
                              </div>
                            )}
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                ))}
              </div>
            </section>
          ))
        )}
      </div>

      {form && (
        <OpenGymForm
          key={form === "new" ? "new" : form.id}
          series={form === "new" ? undefined : form}
          existing={data ?? []}
          coaches={coaches}
          branches={branches}
          onClose={() => setForm(null)}
          onSaved={(message) => {
            toast.success("Open Gym saved.", message);
            reload();
          }}
        />
      )}

      <ConfirmDialog
        open={confirming !== null}
        busy={busy}
        destructive={confirming?.action === "remove"}
        title={
          confirming?.action === "remove"
            ? "Remove this Open Gym slot?"
            : confirming?.action === "activate"
              ? "Activate this Open Gym slot?"
              : "Deactivate this Open Gym slot?"
        }
        confirmLabel={
          confirming?.action === "remove"
            ? "Remove slot"
            : confirming?.action === "activate"
              ? "Activate"
              : "Deactivate"
        }
        message={
          confirming && (
            <div className="space-y-3">
              <p>
                <strong className="text-fg">
                  {formatTimeRange(confirming.slot.startTime, confirming.slot.endTime)}
                </strong>{" "}
                on{" "}
                {runsOn(confirming.slot)
                  .map((day) => WEEKDAY_NAMES[day])
                  .join(", ")}
                {confirming.slot.branchName ? ` at ${confirming.slot.branchName}` : ""}.
              </p>
              <p>
                {confirming.action === "activate"
                  ? "Future sessions are scheduled again and members can book them."
                  : confirming.action === "remove"
                    ? "Future sessions nobody has booked are removed. Past and booked sessions stay; cancel a booked one from the calendar."
                    : "Future sessions nobody has booked are taken off the schedule until it is activated again. Past and booked sessions stay."}
              </p>
              <FormError message={actionError} />
            </div>
          )
        }
        onConfirm={() => void runConfirmed()}
        onCancel={() => setConfirming(null)}
      />
    </div>
  );
}

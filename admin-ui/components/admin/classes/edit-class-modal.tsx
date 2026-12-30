"use client";

import { useCallback, useMemo, useState } from "react";

import { useLoad } from "@/components/admin/staff-leaves/leave-shared";
import { ConfirmDialog } from "@/components/ui/modal";
import {
  endClassSeries,
  getClassSeries,
  seriesToRecurrence,
  updateClassSchedule,
  updateClassSeries,
} from "@/lib/api/classes";
import { errorMessageOf } from "@/lib/api/http";
import type { RecurrenceRule } from "@/lib/classes/recurrence";
import { dateKey, editTarget, effectiveFromFor } from "@/lib/classes/schedule";
import { todayInJakarta } from "@/lib/format";
import { classToFormValues, type ApiClass } from "./classes.types";
import { CreateClassModal, type ClassFormValues, type SeriesScope } from "./create-class-modal";

type Props = {
  /** Mounted per class: the parent renders this only while one is being edited. */
  cls: ApiClass;
  onClose: () => void;
  trainerOptions: Array<{ id: string; name: string }>;
  /** Called after a save; series changes pass the backend's summary. */
  onSuccess: (message?: string) => void;
  /** Opens the workout for this occurrence, when the viewer may write one. */
  onManageWorkout?: (cls: ApiClass) => void;
};

export function EditClassModal({
  cls,
  onClose,
  trainerOptions,
  onSuccess,
  onManageWorkout,
}: Props) {
  const seriesId = cls.seriesId ?? null;
  const occurrenceDate = dateKey(cls.classDate);
  const [endOpen, setEndOpen] = useState(false);
  const [endDate, setEndDate] = useState("");
  const [ending, setEnding] = useState(false);
  const [endError, setEndError] = useState("");

  // "This and future classes" edits the rule the series repeats on.
  const loadRule = useCallback(
    async () => (seriesId ? seriesToRecurrence(await getClassSeries(seriesId)) : null),
    [seriesId]
  );
  const rule = useLoad(loadRule, "Failed to load recurring class");

  const handleSubmit = useCallback(
    async (values: ClassFormValues, recurrence?: RecurrenceRule, scope?: SeriesScope) => {
      const target = editTarget(
        cls,
        scope ? "following" : "one",
        scope?.effectiveFrom ?? "",
        todayInJakarta()
      );
      if (target.kind === "series" && recurrence) {
        const result = await updateClassSeries(
          target.seriesId,
          values,
          recurrence,
          target.effectiveFrom
        );
        onSuccess(result.message || "Recurring class updated.");
        return;
      }
      await updateClassSchedule(cls.id, values);
      onSuccess();
    },
    [cls, onSuccess]
  );

  async function confirmEnd() {
    if (!seriesId || ending) return;
    if (!endDate) {
      setEndError("Choose the last date the class runs.");
      return;
    }
    setEnding(true);
    setEndError("");
    try {
      const result = await endClassSeries(seriesId, endDate);
      setEndOpen(false);
      onClose();
      onSuccess(result.message || "Recurring class ended.");
    } catch (err) {
      setEndError(errorMessageOf(err, "Failed to end recurring class"));
    } finally {
      setEnding(false);
    }
  }

  const initialValues = useMemo(() => classToFormValues(cls), [cls]);

  const seriesEdit = seriesId
    ? {
        occurrenceDate,
        recurrence: rule.data,
        loading: rule.loading,
        error: rule.error ?? "",
        onEndRepeating: () => {
          setEndDate(effectiveFromFor(occurrenceDate, todayInJakarta()));
          setEndError("");
          setEndOpen(true);
        },
      }
    : undefined;

  return (
    <>
      <CreateClassModal
        open
        onClose={onClose}
        title="Edit Class"
        submitLabel="Save Changes"
        allowRateOverride
        initialValues={initialValues}
        trainerOptions={trainerOptions}
        seriesEdit={seriesEdit}
        onManageWorkout={onManageWorkout ? () => onManageWorkout(cls) : undefined}
        onSubmit={handleSubmit}
      />
      <ConfirmDialog
        open={endOpen}
        title="End Repeating"
        confirmLabel="End repeating"
        destructive
        busy={ending}
        onCancel={() => setEndOpen(false)}
        onConfirm={() => void confirmEnd()}
        message={
          <div className="space-y-3">
            <p>
              The class stops repeating after the last date. Later classes nobody has
              booked are removed; classes with bookings are kept.
            </p>
            <div>
              <label className="block text-muted text-sm mb-1" htmlFor="series-last-date">
                Last date <span className="text-danger">*</span>
              </label>
              <input
                id="series-last-date"
                type="date"
                value={endDate}
                min={todayInJakarta()}
                onChange={(e) => setEndDate(e.target.value)}
                style={{ colorScheme: "dark" }}
                className="w-full bg-sidebar border border-border text-fg px-4 py-3 rounded-lg focus:outline-none focus:border-sweat"
              />
            </div>
            {endError && <p className="text-sm text-danger">{endError}</p>}
          </div>
        }
      />
    </>
  );
}

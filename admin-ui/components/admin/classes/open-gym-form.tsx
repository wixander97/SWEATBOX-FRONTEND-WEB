"use client";

import { useState, type FormEvent } from "react";

import { Field, FormError, InfoNote, inputClass } from "@/components/ui/field";
import { Modal, SecondaryButton, SubmitButton } from "@/components/ui/modal";
import { branchLabel, type Branch } from "@/lib/api/branches";
import {
  createOpenGymSlots,
  updateClassSeries,
  type ClassSeries,
} from "@/lib/api/classes";
import { errorMessageOf } from "@/lib/api/http";
import {
  DAY_ORDER,
  MAX_SLOTS,
  generateSlots,
  planProblem,
  runsOn,
  slotProblems,
  slotTimeToWire,
  type SlotInput,
} from "@/lib/classes/open-gym";
import { WEEKDAY_NAMES, dateKey, effectiveFromFor, formatClassDate } from "@/lib/classes/schedule";
import { todayInJakarta } from "@/lib/format";

type SlotRow = SlotInput & { key: number };

const EVERY_OPTIONS = [
  { minutes: 60, label: "1 hour" },
  { minutes: 90, label: "1.5 hours" },
  { minutes: 120, label: "2 hours" },
  { minutes: 180, label: "3 hours" },
];

/**
 * Add many Open Gym slots at once, or edit one saved slot (`series`).
 *
 * Mounted per opening. Every slot is saved as its own recurring entry, so each
 * dated session keeps its own capacity, bookings and attendance.
 */
export function OpenGymForm({
  series,
  existing,
  coaches,
  branches,
  onClose,
  onSaved,
}: {
  series?: ClassSeries;
  existing: ClassSeries[];
  coaches: Array<{ id: string; name: string }>;
  branches: Branch[];
  onClose: () => void;
  onSaved: (message: string) => void;
}) {
  const today = todayInJakarta();
  /** An edit starts today, or on the slot's first day; never in the past. */
  const effectiveFrom = series ? effectiveFromFor(dateKey(series.startDate), today) : "";
  const [branchId, setBranchId] = useState(series?.branchId ?? "");
  const [roomName, setRoomName] = useState(series?.roomName ?? "Main Hall");
  const [coachId, setCoachId] = useState(series?.coachId ?? "");
  const [name, setName] = useState(series?.className ?? "Open Gym");
  const [description, setDescription] = useState(series?.description ?? "");
  const [days, setDays] = useState<number[]>(series ? runsOn(series) : []);
  const [beginDate, setBeginDate] = useState(series ? effectiveFrom : today);
  const [noEndDate, setNoEndDate] = useState(
    series ? series.noEndDate || !series.endDate : true
  );
  const [until, setUntil] = useState(dateKey(series?.endDate));
  const [slots, setSlots] = useState<SlotRow[]>(() => [
    series
      ? {
          key: 0,
          startTime: series.startTime.slice(0, 5),
          endTime: series.endTime.slice(0, 5),
          capacity: series.capacity,
        }
      : { key: 0, startTime: "07:00", endTime: "09:00", capacity: 20 },
  ]);
  const [nextKey, setNextKey] = useState(1);
  const [range, setRange] = useState({ from: "07:00", to: "19:00", every: 120, capacity: 20 });
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  const plan = {
    branchId,
    roomName,
    daysOfWeek: days,
    beginDate,
    until: noEndDate ? "" : until,
    coachId,
  };
  const problems = slotProblems(slots, plan, existing, series?.id);

  function setSlot(key: number, patch: Partial<SlotInput>) {
    setSlots((rows) => rows.map((row) => (row.key === key ? { ...row, ...patch } : row)));
  }

  function addSlot() {
    const last = slots[slots.length - 1];
    // Continue where the last slot ends, for the same length when it fits.
    const [next] = last
      ? generateSlots(
          last.endTime,
          "23:59",
          minutesBetween(last.startTime, last.endTime),
          last.capacity
        )
      : [];
    setSlots([
      ...slots,
      {
        key: nextKey,
        ...(next ?? { startTime: "", endTime: "", capacity: last?.capacity ?? 20 }),
      },
    ]);
    setNextKey(nextKey + 1);
  }

  function generate() {
    const made = generateSlots(range.from, range.to, range.every, range.capacity);
    if (made.length === 0) {
      setError("No full slot fits between these times.");
      return;
    }
    if (made.length > MAX_SLOTS) {
      setError(`Add at most ${MAX_SLOTS} time slots at a time.`);
      return;
    }
    setError("");
    setSlots(made.map((slot, i) => ({ ...slot, key: nextKey + i })));
    setNextKey(nextKey + made.length);
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (submitting) return;
    const problem =
      planProblem(plan) ??
      (!noEndDate && !until ? "Choose the end date, or select No end date." : null) ??
      (slots.length === 0 ? "Add at least one time slot." : null) ??
      (slots.length > MAX_SLOTS ? `Add at most ${MAX_SLOTS} time slots at a time.` : null) ??
      (problems.some(Boolean) ? "Fix the time slots marked below." : null);
    if (problem) {
      setError(problem);
      return;
    }
    setSubmitting(true);
    setError("");
    try {
      const wire = slots.map((slot) => ({
        startTime: slotTimeToWire(slot.startTime),
        endTime: slotTimeToWire(slot.endTime),
        capacity: slot.capacity,
      }));
      if (series) {
        const everyDay = days.length === 7;
        const frequency =
          series.frequency === "daily" && !everyDay ? "weekly" : series.frequency;
        const result = await updateClassSeries(
          series.id,
          {
            className: name.trim() || "Open Gym",
            coachId,
            branchId,
            classDate: effectiveFrom,
            startTime: wire[0].startTime,
            endTime: wire[0].endTime,
            durationMinutes: minutesBetween(slots[0].startTime, slots[0].endTime),
            capacity: wire[0].capacity,
            roomName: roomName.trim(),
            description,
            classType: "Open Gym",
            difficultyLevel: series.difficultyLevel ?? "",
            isActive: true,
            // Not edited here, so sent back as they are.
            assistantCoaches: (series.assistantCoachIds ?? [])
              .filter((id) => id !== coachId)
              .map((id) => ({ coachId: id })),
          },
          {
            frequency,
            daysOfWeek: frequency === "daily" ? [] : days,
            noEndDate,
            until: plan.until,
          },
          effectiveFrom
        );
        onSaved(result.message || "Open Gym slot updated.");
      } else {
        const result = await createOpenGymSlots({
          name: name.trim() || "Open Gym",
          branchId,
          coachId,
          roomName: roomName.trim(),
          description,
          beginDate,
          daysOfWeek: days,
          noEndDate,
          ...(noEndDate ? {} : { until }),
          slots: wire,
        });
        onSaved(result.message || "Open Gym slots created.");
      }
      onClose();
    } catch (err) {
      setError(errorMessageOf(err, "Failed to save the Open Gym slots"));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Modal
      open
      onClose={onClose}
      busy={submitting}
      size="lg"
      title={series ? "Edit Open Gym Slot" : "Add Open Gym Slots"}
      subtitle="Each slot repeats weekly with its own capacity and bookings"
      footer={
        <div className="space-y-3">
          <FormError message={error} />
          <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-3">
            <SecondaryButton onClick={onClose} disabled={submitting}>
              Cancel
            </SecondaryButton>
            <SubmitButton form="open-gym-form" submitting={submitting}>
              {series
                ? "Save Changes"
                : `Create ${slots.length} ${slots.length === 1 ? "Slot" : "Slots"}`}
            </SubmitButton>
          </div>
        </div>
      }
    >
      <form id="open-gym-form" onSubmit={submit} className="space-y-5" noValidate>
        {series && (
          <InfoNote>
            Changes apply from {formatClassDate(effectiveFrom)} on. Past sessions never
            change.
          </InfoNote>
        )}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <Field
            label="Branch"
            htmlFor="og-branch"
            required
            hint={series ? "A slot cannot move to another branch." : undefined}
          >
            <select
              id="og-branch"
              value={branchId}
              onChange={(e) => setBranchId(e.target.value)}
              disabled={Boolean(series)}
              className={inputClass()}
            >
              <option value="">Select branch</option>
              {branches.map((b) => (
                <option key={b.id} value={b.id}>
                  {branchLabel(b)}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Location" htmlFor="og-room" required>
            <input
              id="og-room"
              value={roomName}
              onChange={(e) => setRoomName(e.target.value)}
              className={inputClass()}
            />
          </Field>
          <Field label="Coach on duty" htmlFor="og-coach" required>
            <select
              id="og-coach"
              value={coachId}
              onChange={(e) => setCoachId(e.target.value)}
              className={inputClass()}
            >
              <option value="">Select coach</option>
              {coaches.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Name" htmlFor="og-name">
            <input
              id="og-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className={inputClass()}
            />
          </Field>
        </div>

        <fieldset>
          <legend className="block text-muted text-sm mb-1">Repeats every week on *</legend>
          <div className="flex flex-wrap gap-2">
            {DAY_ORDER.map((day) => {
              const on = days.includes(day);
              return (
                <button
                  key={day}
                  type="button"
                  aria-pressed={on}
                  aria-label={WEEKDAY_NAMES[day]}
                  onClick={() =>
                    setDays(on ? days.filter((d) => d !== day) : [...days, day].sort())
                  }
                  className={`px-3 py-2 rounded-lg text-xs font-bold border transition ${
                    on
                      ? "bg-sweat text-black border-sweat"
                      : "bg-sidebar border-border text-muted hover:text-fg"
                  }`}
                >
                  {WEEKDAY_NAMES[day].slice(0, 3)}
                </button>
              );
            })}
          </div>
        </fieldset>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {!series && (
            <Field label="Begin date" htmlFor="og-begin" required>
              <input
                id="og-begin"
                type="date"
                min={today}
                value={beginDate}
                onChange={(e) => setBeginDate(e.target.value)}
                className={`[color-scheme:dark] ${inputClass()}`}
              />
            </Field>
          )}
          <div>
            <Field label="Until (last date)" htmlFor="og-until">
              <input
                id="og-until"
                type="date"
                min={beginDate || today}
                value={noEndDate ? "" : until}
                onChange={(e) => setUntil(e.target.value)}
                disabled={noEndDate}
                className={`[color-scheme:dark] ${inputClass()}`}
              />
            </Field>
            <label className="mt-2 flex items-center gap-2 text-sm text-fg-soft">
              <input
                type="checkbox"
                checked={noEndDate}
                onChange={(e) => setNoEndDate(e.target.checked)}
                className="accent-sweat"
              />
              No end date
            </label>
          </div>
        </div>

        {!series && (
          <fieldset className="border border-border rounded-lg p-3">
            <legend className="px-1 text-xs font-bold uppercase text-muted">
              Generate back-to-back slots
            </legend>
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 items-end">
              <Field label="From" htmlFor="og-gen-from">
                <input
                  id="og-gen-from"
                  type="time"
                  value={range.from}
                  onChange={(e) => setRange({ ...range, from: e.target.value })}
                  className={`[color-scheme:dark] ${inputClass()}`}
                />
              </Field>
              <Field label="To" htmlFor="og-gen-to">
                <input
                  id="og-gen-to"
                  type="time"
                  value={range.to}
                  onChange={(e) => setRange({ ...range, to: e.target.value })}
                  className={`[color-scheme:dark] ${inputClass()}`}
                />
              </Field>
              <Field label="Every" htmlFor="og-gen-every">
                <select
                  id="og-gen-every"
                  value={range.every}
                  onChange={(e) => setRange({ ...range, every: Number(e.target.value) })}
                  className={inputClass()}
                >
                  {EVERY_OPTIONS.map((o) => (
                    <option key={o.minutes} value={o.minutes}>
                      {o.label}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Capacity" htmlFor="og-gen-capacity">
                <input
                  id="og-gen-capacity"
                  type="number"
                  min={1}
                  value={range.capacity || ""}
                  onChange={(e) => setRange({ ...range, capacity: Number(e.target.value) })}
                  className={inputClass()}
                />
              </Field>
              <SecondaryButton onClick={generate}>Generate</SecondaryButton>
            </div>
            <p className="text-xs text-muted mt-2">This replaces the time slots below.</p>
          </fieldset>
        )}

        <fieldset className="space-y-2">
          <legend className="block text-muted text-sm mb-1">
            {series ? "Time slot" : "Time slots"} *
          </legend>
          {slots.map((slot, index) => {
            const problem = problems[index];
            return (
              <div key={slot.key}>
                <div className="flex items-center gap-2">
                  <input
                    type="time"
                    aria-label={`Slot ${index + 1} start time`}
                    value={slot.startTime}
                    onChange={(e) => setSlot(slot.key, { startTime: e.target.value })}
                    className={`[color-scheme:dark] ${inputClass(Boolean(problem))}`}
                  />
                  <span aria-hidden className="text-muted">
                    –
                  </span>
                  <input
                    type="time"
                    aria-label={`Slot ${index + 1} end time`}
                    value={slot.endTime}
                    onChange={(e) => setSlot(slot.key, { endTime: e.target.value })}
                    className={`[color-scheme:dark] ${inputClass(Boolean(problem))}`}
                  />
                  <input
                    type="number"
                    min={1}
                    aria-label={`Slot ${index + 1} capacity`}
                    title="Capacity"
                    value={slot.capacity || ""}
                    onChange={(e) => setSlot(slot.key, { capacity: Number(e.target.value) })}
                    className={inputClass()}
                  />
                  {!series && (
                    <button
                      type="button"
                      onClick={() => setSlots(slots.filter((s) => s.key !== slot.key))}
                      disabled={slots.length === 1}
                      aria-label={`Remove slot ${index + 1}`}
                      title="Remove slot"
                      className="shrink-0 px-2 text-danger disabled:opacity-30"
                    >
                      <i className="fas fa-trash" aria-hidden />
                    </button>
                  )}
                </div>
                {problem && <p className="text-xs text-danger mt-1">{problem}</p>}
              </div>
            );
          })}
          {!series && (
            <button
              type="button"
              onClick={addSlot}
              disabled={slots.length >= MAX_SLOTS}
              className="text-xs font-bold text-accent-ink hover:underline disabled:opacity-50"
            >
              <i className="fas fa-plus mr-1" aria-hidden />
              Add another slot
            </button>
          )}
        </fieldset>

        <Field label="Description" htmlFor="og-description">
          <textarea
            id="og-description"
            rows={2}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            className={inputClass()}
          />
        </Field>
      </form>
    </Modal>
  );
}

function minutesBetween(start: string, end: string): number {
  const minutes = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));
  return minutes(end) - minutes(start);
}

"use client";

import { useCallback, useMemo } from "react";

import { useLoad } from "@/components/admin/staff-leaves/leave-shared";
import { bookedCountOf, listClassSchedulesInRange, type ApiClass } from "@/lib/api/classes";
import {
  WEEKDAY_NAMES,
  dateKey,
  formatClassDate,
  formatTimeRange,
  gridHours,
  groupByDate,
  isOpenGymClass,
  matchesSharedFilters,
  periodTitle,
  shiftAnchor,
  visibleDays,
  weekdayIndex,
  weekdayName,
  type CalendarMode,
  type ClassFilters,
} from "@/lib/classes/schedule";
import { todayInJakarta } from "@/lib/format";

type Props = {
  mode: CalendarMode;
  /** The selected `YYYY-MM-DD`, owned by the parent so it survives view changes. */
  anchor: string;
  onNavigate: (mode: CalendarMode, anchor: string) => void;
  /** Coach, class and location, shared with the list. */
  filters: ClassFilters;
  onSelect: (cls: ApiClass) => void;
  /** Click on an empty day or time slot; absent when the viewer may not write. */
  onCreate?: (date: string, startTime?: string) => void;
  /** Bumped by the parent after any change so the calendar refetches. */
  refreshKey: number;
};

const MODES: Array<{ key: CalendarMode; label: string }> = [
  { key: "month", label: "Month" },
  { key: "week", label: "Week" },
  { key: "day", label: "Day" },
];

const NAV_BUTTON =
  "h-9 rounded-lg bg-sidebar border border-border text-fg-soft hover:text-fg transition";

function eventTone(c: ApiClass): string {
  if (c.isCancelled) return "border-red-500/40 bg-red-500/10 hover:bg-red-500/15";
  if (c.isCompleted) return "border-border bg-gray-500/10 hover:bg-gray-500/15";
  if (isOpenGymClass(c)) return "border-blue-500/40 bg-blue-500/10 hover:bg-blue-500/20";
  return "border-sweat/40 bg-sweat/10 hover:bg-sweat/20";
}

function EventChip({ c, onSelect }: { c: ApiClass; onSelect: (c: ApiClass) => void }) {
  const booked = `${bookedCountOf(c)} / ${c.capacity ?? 0}`;
  return (
    <button
      type="button"
      onClick={() => onSelect(c)}
      className={`w-full text-left rounded-md border px-2 py-1 transition ${eventTone(c)}`}
      title={[c.className, c.coachName, c.branchName, c.roomName].filter(Boolean).join(" · ")}
      aria-label={`${c.className}, ${weekdayName(c.classDate)} ${formatClassDate(c.classDate)}, ${formatTimeRange(c.startTime, c.endTime)}, ${c.coachName ?? "no coach"}, ${c.isCancelled ? "cancelled" : `${booked} booked`}`}
    >
      <span className="flex items-center justify-between gap-1 text-[11px] font-bold text-fg leading-tight">
        {formatTimeRange(c.startTime, c.endTime)}
        {c.seriesId && <i className="fas fa-repeat text-[9px] text-muted" aria-hidden />}
      </span>
      <span
        className={`block text-[11px] text-fg-soft truncate ${c.isCancelled ? "line-through" : ""}`}
      >
        {c.className}
      </span>
      <span className="block text-[10px] text-muted truncate">
        {[c.coachName, c.branchName].filter(Boolean).join(" · ") || "-"}
      </span>
      <span className={`block text-[10px] ${c.isCancelled ? "text-danger" : "text-accent-ink"}`}>
        {c.isCancelled ? "Cancelled" : booked}
      </span>
    </button>
  );
}

function AddButton({
  label,
  onClick,
  className,
}: {
  label: string;
  onClick: () => void;
  className: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      title={label}
      className={`w-full flex-1 rounded-md border border-dashed border-transparent text-muted opacity-0 hover:opacity-100 focus-visible:opacity-100 hover:border-sweat/60 hover:bg-sweat/5 transition ${className}`}
    >
      <i className="fas fa-plus text-[10px]" aria-hidden />
    </button>
  );
}

/**
 * Month / week / day scheduling calendar.
 *
 * Only the days on screen are fetched. `useLoad` drops the answer to a period
 * already navigated away from, so fast clicking cannot show the wrong month.
 */
export function ClassCalendar({
  mode,
  anchor,
  onNavigate,
  filters,
  onSelect,
  onCreate,
  refreshKey,
}: Props) {
  const days = useMemo(() => visibleDays(mode, anchor), [mode, anchor]);
  const start = days[0];
  const end = days[days.length - 1];
  const { branchId, coachId } = filters;

  const load = useCallback(async () => {
    void refreshKey;
    const classes = await listClassSchedulesInRange({ start, end }, { branchId, coachId });
    return { start, end, classes };
  }, [start, end, branchId, coachId, refreshKey]);
  const { data, error, loading, reload } = useLoad(load, "Failed to load class schedules");

  // Until the new period arrives, the previous one's classes must not show in it.
  const classes = data?.start === start && data.end === end ? data.classes : null;
  const byDate = useMemo(
    () => groupByDate((classes ?? []).filter((c) => matchesSharedFilters(c, filters))),
    [classes, filters]
  );

  const today = todayInJakarta();
  const eventsOn = (day: string) => byDate.get(day) ?? [];
  const canCreateOn = (day: string) => Boolean(onCreate) && day >= today;
  const visibleCount = days.reduce((sum, day) => sum + eventsOn(day).length, 0);

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => onNavigate(mode, shiftAnchor(mode, anchor, -1))}
            className={`w-9 ${NAV_BUTTON}`}
            aria-label={`Previous ${mode}`}
          >
            <i className="fas fa-chevron-left" aria-hidden />
          </button>
          <button
            type="button"
            onClick={() => onNavigate(mode, today)}
            className={`px-3 text-xs font-bold ${NAV_BUTTON}`}
          >
            Today
          </button>
          <button
            type="button"
            onClick={() => onNavigate(mode, shiftAnchor(mode, anchor, 1))}
            className={`w-9 ${NAV_BUTTON}`}
            aria-label={`Next ${mode}`}
          >
            <i className="fas fa-chevron-right" aria-hidden />
          </button>
          <h3
            className="ml-2 text-base sm:text-lg font-bold font-display uppercase text-fg"
            aria-live="polite"
          >
            {periodTitle(mode, anchor)}
          </h3>
          {loading && (
            <i className="fas fa-circle-notch fa-spin text-accent-ink" role="status" aria-label="Loading classes" />
          )}
        </div>

        <div className="flex items-center gap-2">
          <input
            type="date"
            aria-label="Go to date"
            value={anchor}
            onChange={(e) => {
              if (e.target.value) onNavigate(mode, e.target.value);
            }}
            className="[color-scheme:dark] bg-sidebar border border-border text-fg px-3 h-9 rounded-lg text-xs focus:outline-none focus:border-sweat"
          />
          <div className="flex gap-1" role="group" aria-label="Calendar view">
            {MODES.map((m) => (
              <button
                key={m.key}
                type="button"
                aria-pressed={mode === m.key}
                onClick={() => onNavigate(m.key, anchor)}
                className={`px-3 h-9 rounded-lg text-xs font-bold border transition ${
                  mode === m.key
                    ? "bg-sweat text-black border-sweat"
                    : "bg-sidebar border-border text-muted hover:text-fg"
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {error ? (
        <div className="py-12 text-center space-y-3">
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
      ) : (
        <>
          {classes && visibleCount === 0 && (
            <p className="text-sm text-muted text-center py-2">
              No classes in this {mode}.
              {onCreate ? " Click an empty day or time to schedule one." : ""}
            </p>
          )}
          <div className={`overflow-x-auto transition ${classes ? "" : "opacity-50"}`}>
            {mode === "month" ? (
              <div className="min-w-[760px]">
                <div className="grid grid-cols-7 gap-px bg-border border border-border rounded-t-lg overflow-hidden">
                  {WEEKDAY_NAMES.map((name) => (
                    <div
                      key={name}
                      className="bg-sidebar px-2 py-2 text-[11px] font-bold uppercase text-muted text-center"
                    >
                      {name.slice(0, 3)}
                    </div>
                  ))}
                </div>
                <div className="grid grid-cols-7 gap-px bg-border border border-t-0 border-border rounded-b-lg overflow-hidden">
                  {days.map((day) => {
                    const events = eventsOn(day);
                    return (
                      <div
                        key={day}
                        className={`bg-card p-1.5 min-h-[112px] flex flex-col gap-1 ${
                          day.slice(0, 7) === anchor.slice(0, 7) ? "" : "opacity-50"
                        }`}
                      >
                        <div className="flex justify-between items-center">
                          <button
                            type="button"
                            onClick={() => onNavigate("day", day)}
                            aria-label={`Open ${weekdayName(day)} ${formatClassDate(day)}`}
                            aria-current={day === today ? "date" : undefined}
                            className={`text-[11px] font-bold rounded px-1.5 ${
                              day === today ? "bg-sweat text-black" : "text-muted hover:text-fg"
                            }`}
                          >
                            {Number(day.slice(8))}
                          </button>
                          {events.length > 0 && (
                            <span className="text-[10px] text-muted">{events.length}</span>
                          )}
                        </div>
                        {events.slice(0, 3).map((c) => (
                          <EventChip key={c.id} c={c} onSelect={onSelect} />
                        ))}
                        {events.length > 3 && (
                          <button
                            type="button"
                            onClick={() => onNavigate("day", day)}
                            className="w-full text-[10px] text-muted hover:text-accent-ink text-left px-1"
                          >
                            +{events.length - 3} more
                          </button>
                        )}
                        {canCreateOn(day) && (
                          <AddButton
                            label={`Create a class on ${weekdayName(day)} ${formatClassDate(day)}`}
                            onClick={() => onCreate?.(day)}
                            className="min-h-6"
                          />
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            ) : (
              <TimeGrid
                days={days}
                today={today}
                byDate={byDate}
                onSelect={onSelect}
                onOpenDay={mode === "week" ? (day) => onNavigate("day", day) : undefined}
                onCreate={onCreate}
                canCreateOn={canCreateOn}
              />
            )}
          </div>
        </>
      )}
    </div>
  );
}

/** Hours down, days across; a class sits in the hour it starts. */
function TimeGrid({
  days,
  today,
  byDate,
  onSelect,
  onOpenDay,
  onCreate,
  canCreateOn,
}: {
  days: string[];
  today: string;
  byDate: Map<string, ApiClass[]>;
  onSelect: (cls: ApiClass) => void;
  onOpenDay?: (day: string) => void;
  onCreate?: (date: string, startTime?: string) => void;
  canCreateOn: (day: string) => boolean;
}) {
  const shown = days.flatMap((day) => byDate.get(day) ?? []);
  const hours = gridHours(shown.map((c) => c.startTime));

  return (
    <table
      className={`w-full table-fixed border-collapse text-left ${days.length > 1 ? "min-w-[900px]" : ""}`}
    >
      <thead>
        <tr>
          <th className="w-14 border border-border bg-sidebar" scope="col">
            <span className="sr-only">Time</span>
          </th>
          {days.map((day) => {
            const label = `${WEEKDAY_NAMES[weekdayIndex(day)].slice(0, 3)} ${Number(day.slice(8))}`;
            return (
              <th
                key={day}
                scope="col"
                aria-current={day === today ? "date" : undefined}
                className={`border border-border px-2 py-2 text-[11px] font-bold uppercase text-center ${
                  day === today ? "bg-sweat text-black" : "bg-sidebar text-muted"
                }`}
              >
                {onOpenDay ? (
                  <button
                    type="button"
                    onClick={() => onOpenDay(day)}
                    aria-label={`Open ${weekdayName(day)} ${formatClassDate(day)}`}
                    className="uppercase"
                  >
                    {label}
                  </button>
                ) : (
                  label
                )}
              </th>
            );
          })}
        </tr>
      </thead>
      <tbody>
        {hours.map((hour) => {
          const time = `${String(hour).padStart(2, "0")}:00`;
          return (
            <tr key={hour}>
              <th
                scope="row"
                className="border border-border bg-sidebar px-2 py-1 align-top text-[11px] font-mono text-muted"
              >
                {time}
              </th>
              {days.map((day) => (
                <td key={day} className="h-12 border border-border p-1 align-top">
                  <div className="flex h-full min-h-10 flex-col gap-1">
                    {(byDate.get(dateKey(day)) ?? [])
                      .filter((c) => Number.parseInt(c.startTime ?? "", 10) === hour)
                      .map((c) => (
                        <EventChip key={c.id} c={c} onSelect={onSelect} />
                      ))}
                    {canCreateOn(day) && (
                      <AddButton
                        label={`Create a class on ${weekdayName(day)} ${formatClassDate(day)} at ${time}`}
                        onClick={() => onCreate?.(day, time)}
                        className="min-h-4"
                      />
                    )}
                  </div>
                </td>
              ))}
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

"use client";

import { EmptyState, ErrorState, LoadingState } from "@/components/ui/table-states";
import { bookedCountOf, type ApiClass } from "@/lib/api/classes";
import {
  ariaSort,
  formatClassDate,
  formatTimeRange,
  isClosedClass,
  weekdayName,
  type ClassSort,
  type ClassSortKey,
} from "@/lib/classes/schedule";
import { ClassKindBadges, ClassStatusBadge } from "./class-badges";

const COLUMNS: Array<{ label: string; key: ClassSortKey | null }> = [
  { label: "Class Date", key: "date" },
  { label: "Time", key: "time" },
  { label: "Class Name", key: "className" },
  { label: "Coach", key: "coach" },
  { label: "Location", key: "location" },
  { label: "Capacity", key: null },
  { label: "Status", key: "status" },
];

type RowAction = (cls: ApiClass) => void;

export type ClassRowActions = {
  onView: RowAction;
  /** Each is absent when the viewer may not do it. */
  onWorkout?: RowAction;
  onEdit?: RowAction;
  onDuplicate?: RowAction;
  onCancel?: RowAction;
  onDelete?: RowAction;
  /** The class whose workout or copy is being fetched. */
  busyId: string | null;
};

function IconButton({
  label,
  icon,
  onClick,
  disabled,
  className = "text-fg hover:text-accent-ink",
}: {
  label: string;
  icon: string;
  onClick: () => void;
  disabled?: boolean;
  className?: string;
}) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      onClick={onClick}
      disabled={disabled}
      className={`mx-1 disabled:opacity-50 ${className}`}
    >
      <i className={`fas ${icon}`} aria-hidden />
    </button>
  );
}

export function ClassListTable({
  rows,
  loading,
  error,
  onRetry,
  filtered,
  sort,
  onSort,
  branchBadgeClass,
  actions,
}: {
  /** Null until the first answer. */
  rows: ApiClass[] | null;
  loading: boolean;
  error: string | null;
  onRetry: () => void;
  filtered: boolean;
  sort: ClassSort;
  onSort: (key: ClassSortKey) => void;
  branchBadgeClass: (branchId?: string | null) => string;
  actions: ClassRowActions;
}) {
  const colSpan = COLUMNS.length + 1;

  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[900px] text-left text-sm text-muted" aria-busy={loading}>
        <thead className="bg-sidebar text-xs uppercase font-bold text-muted">
          <tr>
            {COLUMNS.map(({ label, key }) => (
              <th
                key={label}
                scope="col"
                className="px-4 py-4"
                aria-sort={key ? ariaSort(sort, key) : undefined}
              >
                {key ? (
                  <button
                    type="button"
                    onClick={() => onSort(key)}
                    className="flex items-center gap-1.5 uppercase hover:text-fg transition"
                  >
                    {label}
                    <i
                      className={`fas ${
                        sort.key !== key
                          ? "fa-sort opacity-50"
                          : sort.dir === "asc"
                            ? "fa-sort-up text-accent-ink"
                            : "fa-sort-down text-accent-ink"
                      }`}
                      aria-hidden
                    />
                  </button>
                ) : (
                  label
                )}
              </th>
            ))}
            <th scope="col" className="px-4 py-4 text-right">
              Actions
            </th>
          </tr>
        </thead>
        <tbody
          className={`divide-y divide-border transition ${loading && rows ? "opacity-50" : ""}`}
        >
          {error ? (
            <ErrorState colSpan={colSpan} message={error} onRetry={onRetry} />
          ) : !rows ? (
            <LoadingState colSpan={colSpan} />
          ) : rows.length === 0 ? (
            <EmptyState
              colSpan={colSpan}
              icon="fa-calendar-xmark"
              title="No classes found"
              description={
                filtered
                  ? "No class matches these filters."
                  : "Classes appear here once they are scheduled."
              }
            />
          ) : (
            rows.map((c) => (
              <ClassRow
                key={c.id}
                c={c}
                branchBadgeClass={branchBadgeClass}
                actions={actions}
              />
            ))
          )}
        </tbody>
      </table>
    </div>
  );
}

function ClassRow({
  c,
  branchBadgeClass,
  actions,
}: {
  c: ApiClass;
  branchBadgeClass: (branchId?: string | null) => string;
  actions: ClassRowActions;
}) {
  const booked = bookedCountOf(c);
  const pct = c.capacity > 0 ? Math.min(100, (booked / c.capacity) * 100) : 0;
  const busy = actions.busyId === c.id;
  const closed = isClosedClass(c);
  const { onWorkout, onEdit, onDuplicate, onCancel, onDelete } = actions;

  return (
    <tr className="table-row transition">
      <td className="px-4 py-4 whitespace-nowrap">
        <span className="block font-medium text-fg">{formatClassDate(c.classDate)}</span>
        <span className="block text-xs">{weekdayName(c.classDate)}</span>
      </td>
      <td className="px-4 py-4 font-bold text-fg whitespace-nowrap">
        {formatTimeRange(c.startTime, c.endTime)}
      </td>
      <td className="px-4 py-4 font-medium text-fg">
        <span className={c.isCancelled ? "line-through text-muted" : ""}>{c.className}</span>
        <span className="mt-1 flex flex-wrap gap-1 empty:hidden">
          <ClassKindBadges cls={c} />
        </span>
      </td>
      <td className="px-4 py-4">{c.coachName || c.coachId || "-"}</td>
      <td className="px-4 py-4">
        <span
          className={`inline-flex items-center px-2 py-1 rounded text-xs font-semibold ${branchBadgeClass(c.branchId)}`}
        >
          {c.branchName || "-"}
        </span>
        {c.roomName && <span className="block text-xs mt-1">{c.roomName}</span>}
      </td>
      <td className="px-4 py-4">
        <div className="bg-fg/10 h-2 rounded-full overflow-hidden w-24">
          <div className="bg-sweat h-full" style={{ width: `${pct}%` }} />
        </div>
        <span className="text-xs mt-1 block">
          {booked} / {c.capacity}
        </span>
      </td>
      <td className="px-4 py-4">
        <ClassStatusBadge cls={c} />
        {c.isCancelled && c.cancelReason && (
          <span className="block text-xs mt-1 max-w-[200px]">{c.cancelReason}</span>
        )}
      </td>
      <td className="px-4 py-4 text-right whitespace-nowrap">
        <IconButton
          label="View Detail"
          icon="fa-eye"
          className="text-muted hover:text-fg"
          onClick={() => actions.onView(c)}
        />
        {onWorkout && (
          <IconButton
            label={
              c.workoutId
                ? `Edit Workout: ${c.workoutTitle || "attached"}${c.workoutStatus ? ` (${c.workoutStatus})` : ""}`
                : "Add Workout"
            }
            icon="fa-dumbbell"
            className={`hover:text-fg ${c.workoutId ? "text-accent-ink" : "text-muted"}`}
            disabled={busy}
            onClick={() => onWorkout(c)}
          />
        )}
        {onEdit && !closed && (
          <IconButton label="Edit" icon="fa-edit" onClick={() => onEdit(c)} />
        )}
        {onDuplicate && (
          <IconButton
            label="Duplicate"
            icon="fa-copy"
            disabled={busy}
            onClick={() => onDuplicate(c)}
          />
        )}
        {onCancel && !closed && (
          <IconButton
            label="Cancel Class"
            icon="fa-ban"
            className="text-warning"
            onClick={() => onCancel(c)}
          />
        )}
        {onDelete && (
          <IconButton
            label="Delete"
            icon="fa-trash"
            className="text-danger"
            onClick={() => onDelete(c)}
          />
        )}
      </td>
    </tr>
  );
}

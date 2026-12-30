"use client";

import { useCallback, useMemo, useState } from "react";

import {
  CancelClassDialog,
  CancelDayDialog,
  DeleteClassDialog,
} from "@/components/admin/classes/cancel-class-dialogs";
import { ClassCalendar } from "@/components/admin/classes/class-calendar";
import { ClassDetailModal } from "@/components/admin/classes/class-detail-modal";
import { ClassFiltersBar } from "@/components/admin/classes/class-filters";
import { ClassListTable } from "@/components/admin/classes/class-list-table";
import { classToFormValues, type ApiClass } from "@/components/admin/classes/classes.types";
import {
  CreateClassModal,
  type ClassFormValues,
} from "@/components/admin/classes/create-class-modal";
import { EditClassModal } from "@/components/admin/classes/edit-class-modal";
import { OpenGymPanel } from "@/components/admin/classes/open-gym-panel";
import { useLoad } from "@/components/admin/staff-leaves/leave-shared";
import { WorkoutFormModal } from "@/components/admin/workout-form-modal";
import { Pagination } from "@/components/ui/table-states";
import { useToast } from "@/components/ui/toast";
import { useRole } from "@/contexts/role-context";
import { branchLabel, listBranches } from "@/lib/api/branches";
import { apiRequest, errorMessage } from "@/lib/api/client";
import {
  bookedCountOf,
  createClassSchedule,
  createRecurringClassSchedules,
  getClassSeries,
  listClassSchedulesInRange,
  listClassSchedulesPage,
  seriesToRecurrence,
} from "@/lib/api/classes";
import { coachLabel, listCoaches } from "@/lib/api/coaches";
import { errorMessageOf } from "@/lib/api/http";
import type { ClassSchedule } from "@/lib/class-schedules";
import { emptyRecurrence, weeklyOn, type RecurrenceRule } from "@/lib/classes/recurrence";
import {
  NO_FILTERS,
  STATUS_TABS,
  addMonths,
  anchorFromList,
  classListQuery,
  classNameOptions,
  classStatusLabel,
  formatClassDate,
  hasFilters,
  periodRange,
  toggleSort,
  weekdayName,
  type CalendarMode,
  type ClassFilters,
  type ClassSort,
  type StatusTab,
} from "@/lib/classes/schedule";
import { downloadXlsx } from "@/lib/export";
import { todayInJakarta } from "@/lib/format";
import type { Workout, WorkoutRequest } from "@/lib/workouts";

const PAGE_SIZE = 10;
const EXPORT_PAGE_SIZE = 100;

type View = "list" | "calendar" | "open-gym";

const VIEWS: Array<{ key: View; label: string; icon: string }> = [
  { key: "list", label: "List", icon: "fa-list" },
  { key: "calendar", label: "Calendar", icon: "fa-calendar-alt" },
  { key: "open-gym", label: "Open Gym", icon: "fa-dumbbell" },
];

/**
 * The workout form works on the class-schedule model; the list here carries the
 * looser `ApiClass`. Only the fields that differ in optionality need filling.
 */
function toClassSchedule(c: ApiClass): ClassSchedule {
  const bookedCount = bookedCountOf(c);
  return {
    ...c,
    bookedCount,
    remainingSlots: c.remainingSlots ?? Math.max(0, c.capacity - bookedCount),
    isCancelled: c.isCancelled ?? false,
    isCompleted: c.isCompleted ?? false,
  };
}

/**
 * Fixed ordered palette for branch colors, shared by the Lokasi legend
 * chips (solid dot) and the table badges (translucent badge). Indices
 * beyond this list cycle modulo its length.
 */
const BRANCH_COLOR_PALETTE: Array<{ dot: string; badge: string }> = [
  { dot: "bg-sky-400", badge: "bg-sky-500/15 text-sky-200 border border-sky-500/35" },
  { dot: "bg-amber-400", badge: "bg-amber-500/15 text-amber-100 border border-amber-500/35" },
  { dot: "bg-emerald-400", badge: "bg-emerald-500/15 text-emerald-200 border border-emerald-500/35" },
  { dot: "bg-rose-400", badge: "bg-rose-500/15 text-rose-200 border border-rose-500/35" },
  { dot: "bg-violet-400", badge: "bg-violet-500/15 text-violet-200 border border-violet-500/35" },
];

const BRANCH_BADGE_FALLBACK = "bg-fg/5 text-fg-soft border border-border";

const loadCoachList = () => listCoaches();
const loadBranchList = () => listBranches();

/** What is open on top of the page; only one at a time. */
type Dialog =
  | { kind: "create"; values: Partial<ClassFormValues> }
  | { kind: "duplicate"; values: Partial<ClassFormValues>; recurrence: RecurrenceRule }
  | { kind: "detail" | "edit" | "cancel" | "delete"; cls: ApiClass }
  | { kind: "cancel-day" }
  | { kind: "workout"; cls: ApiClass; workout: Workout | null };

export function ClassesView({ initialStatus }: { initialStatus?: StatusTab }) {
  const toast = useToast();
  const { can } = useRole();
  const canWriteClass = can("class.write");
  const canDeleteClass = can("class.delete");
  const canCancelDay = can("class.cancelDay");
  const canWriteWorkout = can("workout.write");

  const [view, setView] = useState<View>("list");
  const [status, setStatus] = useState<StatusTab>(initialStatus ?? "all");
  const [filters, setFilters] = useState<ClassFilters>(NO_FILTERS);
  /** Null = the default order, which depends on the tab. */
  const [chosenSort, setSort] = useState<ClassSort | null>(null);
  const [page, setPage] = useState(1);
  /** Calendar period, kept here so it survives switching views. */
  const [mode, setMode] = useState<CalendarMode>("month");
  const [anchor, setAnchor] = useState(todayInJakarta);
  /** Whether staff picked a period in the calendar, for the list to follow. */
  const [periodPicked, setPeriodPicked] = useState(false);
  /** Bumped after any change so whichever view is open refetches. */
  const [refreshKey, setRefreshKey] = useState(0);
  const [notice, setNotice] = useState("");
  const [dialog, setDialog] = useState<Dialog | null>(null);
  /** The class whose workout or series is being fetched before a dialog opens. */
  const [busyId, setBusyId] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);

  const refresh = useCallback(() => setRefreshKey((k) => k + 1), []);
  const closeDialog = useCallback(() => setDialog(null), []);

  // What is coming up reads forwards; everything else newest first.
  const sort: ClassSort =
    chosenSort ?? { key: "date", dir: status === "upcoming" ? "asc" : "desc" };
  const { key: sortKey, dir: sortDir } = sort;

  const loadList = useCallback(async () => {
    void refreshKey;
    const fetchPage = (target: number) =>
      listClassSchedulesPage(
        classListQuery({
          page: target,
          pageSize: PAGE_SIZE,
          status,
          filters,
          sort: { key: sortKey, dir: sortDir },
        }),
        PAGE_SIZE
      );
    const result = await fetchPage(page);
    // Deleting the last row of the last page leaves this page empty.
    if (result.items.length === 0 && page > result.totalPages) {
      return { ...(await fetchPage(result.totalPages)), page: result.totalPages };
    }
    return { ...result, page };
  }, [page, status, filters, sortKey, sortDir, refreshKey]);
  const list = useLoad(
    // Nothing to load while another view is open.
    useMemo(() => (view === "list" ? loadList : async () => null), [view, loadList]),
    "Failed to load class schedules"
  );

  const { data: coachData } = useLoad(loadCoachList, "Failed to load coaches");
  const { data: branchData } = useLoad(loadBranchList, "Failed to load branches");
  const coaches = useMemo(
    () => (coachData ?? []).map((c) => ({ id: c.id, name: coachLabel(c) })),
    [coachData]
  );
  const branches = useMemo(() => branchData ?? [], [branchData]);

  // Names for the class filter: whatever runs around the dates being viewed.
  const namesMonth = (
    view === "list" ? filters.startDate || filters.endDate || anchor : anchor
  ).slice(0, 7);
  const loadNames = useCallback(async () => {
    const first = `${namesMonth}-01`;
    const classes = await listClassSchedulesInRange({
      start: addMonths(first, -1),
      end: periodRange("month", addMonths(first, 1)).end,
    });
    return classes.map((c) => c.className);
  }, [namesMonth]);
  const { data: names } = useLoad(loadNames, "Failed to load class names");
  const classNames = useMemo(
    () =>
      classNameOptions([
        filters.className,
        ...(names ?? []),
        ...(list.data?.items ?? []).map((c) => c.className),
      ]),
    [filters.className, names, list.data]
  );

  // Sorted by name for stable color assignment, shared by legend and badges.
  const legendBranches = useMemo(
    () =>
      branches
        .filter((b) => branchLabel(b).trim().toLowerCase() !== "default branch")
        .sort((a, b) =>
          branchLabel(a).toLowerCase().localeCompare(branchLabel(b).toLowerCase())
        ),
    [branches]
  );
  function branchBadgeClass(branchId?: string | null) {
    const index = legendBranches.findIndex((b) => b.id === branchId);
    return index < 0
      ? BRANCH_BADGE_FALLBACK
      : BRANCH_COLOR_PALETTE[index % BRANCH_COLOR_PALETTE.length].badge;
  }

  function changeFilters(next: ClassFilters) {
    setFilters(next);
    setPage(1);
  }

  function changeView(next: View) {
    if (next === view) return;
    if (next === "calendar" && !periodPicked) {
      setAnchor((current) => anchorFromList(current, filters.startDate, filters.endDate));
    }
    if (next === "list" && periodPicked) {
      const { start, end } = periodRange(mode, anchor);
      changeFilters({ ...filters, startDate: start, endDate: end });
      setPeriodPicked(false);
    }
    setView(next);
  }

  /** The create form, starting from what is already being looked at. */
  function openCreate(classDate = "", startTime?: string) {
    setDialog({
      kind: "create",
      values: {
        classDate,
        ...(startTime ? { startTime } : {}),
        ...(filters.branchId ? { branchId: filters.branchId } : {}),
        ...(filters.coachId ? { coachId: filters.coachId } : {}),
      },
    });
  }

  async function createClass(values: ClassFormValues, recurrence?: RecurrenceRule) {
    setNotice("");

    if (recurrence) {
      // Every occurrence becomes a real class-schedule row, so bookings,
      // capacity and attendance behave exactly as they do for a single class.
      const startDate = values.classDate.slice(0, 10);
      const result = await createRecurringClassSchedules(values, recurrence, startDate);
      if (result.series) {
        // The backend owns the series and reports what it generated.
        setNotice(result.series.message || "Recurring class created.");
        toast.success("Recurring class created.", result.series.message);
      } else {
        if (result.created.length === 0) {
          throw new Error(result.failed[0]?.message || "Failed to create recurring class");
        }
        setNotice(
          result.failed.length === 0
            ? `${result.created.length} schedules created successfully.`
            : `${result.created.length} schedules created, ${result.failed.length} failed: ${result.failed
                .map((f) => `${f.date} (${f.message})`)
                .join("; ")}`
        );
      }
    } else {
      await createClassSchedule(values);
      toast.success("Class created.");
    }
    refresh();
  }

  /**
   * Open the create form as a copy of `cls`: every setting, its date as the
   * Begin Date and, for a series, the same repeat rule. Start Time is focused
   * because a different slot is the usual reason to duplicate.
   */
  async function duplicateClass(cls: ApiClass) {
    const beginDate = cls.classDate ? cls.classDate.slice(0, 10) : "";
    let recurrence = emptyRecurrence();
    if (cls.seriesId) {
      recurrence = weeklyOn(beginDate);
      setBusyId(cls.id);
      try {
        const rule = seriesToRecurrence(await getClassSeries(cls.seriesId));
        // An end date already behind the copy's Begin Date would not repeat.
        recurrence =
          !rule.noEndDate && rule.until && rule.until < beginDate
            ? { ...rule, until: "", noEndDate: true }
            : rule;
      } catch {
        // Fall back to weekly on that weekday with no end date.
      } finally {
        setBusyId(null);
      }
    }
    const values = classToFormValues(cls);
    setDialog({
      kind: "duplicate",
      values: {
        ...values,
        classDate: beginDate,
        // A copy is paid the branch default, like any new class.
        coachRateTierId: null,
        assistantCoaches: (values.assistantCoaches ?? []).map(({ coachId }) => ({
          coachId,
          coachRateTierId: null,
        })),
      },
      recurrence,
    });
  }

  /**
   * Opens the workout for one occurrence, editing the one already attached.
   *
   * Programming belongs to one class on one date, so it is opened from the
   * occurrence rather than typed into the schedule: the same recurring class
   * can run a different workout every day without duplicating the schedule.
   */
  async function manageWorkout(cls: ApiClass) {
    setBusyId(cls.id);
    let workout: Workout | null = null;
    try {
      workout = await apiRequest<Workout>(`/api/workouts/class-schedule/${cls.id}`);
    } catch {
      // A 404 simply means nothing has been written for this class yet.
    } finally {
      setBusyId(null);
    }
    setDialog({ kind: "workout", cls, workout });
  }

  async function saveWorkout(existing: Workout | null, values: WorkoutRequest) {
    try {
      if (existing) {
        await apiRequest(`/api/workouts/${existing.id}`, { method: "PUT", body: values });
        toast.success("Workout updated.");
      } else {
        await apiRequest("/api/workouts", { method: "POST", body: values });
        toast.success("Workout saved for this class.");
      }
    } catch (err) {
      throw new Error(errorMessage(err));
    }
    refresh();
  }

  /** Every class matching the tab, filters and sort, not only this page. */
  async function exportXlsx() {
    if (exporting) return;
    setExporting(true);
    try {
      const rows: ApiClass[] = [];
      for (let target = 1, pages = 1; target <= pages; target++) {
        const result = await listClassSchedulesPage(
          classListQuery({ page: target, pageSize: EXPORT_PAGE_SIZE, status, filters, sort }),
          EXPORT_PAGE_SIZE
        );
        rows.push(...result.items);
        pages = result.totalPages;
      }
      const header = [
        "Class Date",
        "Day",
        "Time",
        "End Time",
        "Class Name",
        "Coach",
        "Location",
        "Enrolled",
        "Capacity",
        "Status",
        "Cancel Reason",
      ];
      await downloadXlsx(
        [
          header,
          ...rows.map((c) => [
            formatClassDate(c.classDate),
            weekdayName(c.classDate),
            c.startTime?.slice(0, 5) || "-",
            c.endTime?.slice(0, 5) || "-",
            c.className || "-",
            c.coachName || c.coachId || "-",
            c.branchName || "-",
            String(bookedCountOf(c)),
            String(c.capacity ?? 0),
            classStatusLabel(c),
            c.isCancelled ? c.cancelReason || "" : "",
          ]),
        ],
        "classes.xlsx"
      );
    } catch (err) {
      toast.error("Export failed.", errorMessageOf(err, "Failed to load class schedules"));
    } finally {
      setExporting(false);
    }
  }

  const onEdit = canWriteClass ? (cls: ApiClass) => setDialog({ kind: "edit", cls }) : undefined;
  const onDuplicate = canWriteClass ? (cls: ApiClass) => void duplicateClass(cls) : undefined;
  const onCancel = canWriteClass
    ? (cls: ApiClass) => setDialog({ kind: "cancel", cls })
    : undefined;
  const onDelete = canDeleteClass
    ? (cls: ApiClass) => setDialog({ kind: "delete", cls })
    : undefined;
  const onWorkout = canWriteWorkout ? (cls: ApiClass) => void manageWorkout(cls) : undefined;
  const onView = (cls: ApiClass) => setDialog({ kind: "detail", cls });

  return (
    <>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div
          className="flex gap-1"
          role="group"
          aria-label="Class Schedule section"
          data-help-target="classes-view-toggle"
        >
          {VIEWS.map((v) => (
            <button
              key={v.key}
              type="button"
              aria-pressed={view === v.key}
              onClick={() => changeView(v.key)}
              className={`px-3 py-2 rounded-lg text-xs font-bold border transition flex items-center gap-2 ${
                view === v.key
                  ? "bg-sweat text-black border-sweat"
                  : "bg-sidebar border-border text-muted hover:text-fg"
              }`}
            >
              <i className={`fas ${v.icon}`} aria-hidden />
              {v.label}
            </button>
          ))}
        </div>
        {view !== "open-gym" && (
          <div className="flex flex-wrap gap-2">
            {canCancelDay && (
              <button
                type="button"
                onClick={() => setDialog({ kind: "cancel-day" })}
                data-help-target="classes-cancel-day"
                className="bg-sidebar border border-border text-fg px-4 py-2 rounded-lg text-sm hover:bg-fg/5 transition flex items-center gap-2"
              >
                <i className="fas fa-calendar-xmark" aria-hidden />
                Cancel a Day
              </button>
            )}
            {canWriteClass && (
              <button
                type="button"
                onClick={() => openCreate(view === "calendar" && mode === "day" ? anchor : "")}
                data-help-target="classes-create"
                className="bg-sweat text-black px-4 py-2 rounded-lg text-sm font-bold hover:bg-yellow-400 transition flex items-center gap-2"
              >
                <i className="fas fa-plus" aria-hidden />
                Create New Class
              </button>
            )}
          </div>
        )}
      </div>

      {notice && (
        <p
          role="status"
          className="mb-4 text-xs text-accent-ink bg-sweat/10 border border-sweat/30 px-3 py-2 rounded flex items-start justify-between gap-3"
        >
          <span>{notice}</span>
          <button
            type="button"
            onClick={() => setNotice("")}
            className="text-muted hover:text-fg shrink-0"
            aria-label="Dismiss"
          >
            <i className="fas fa-times" aria-hidden />
          </button>
        </p>
      )}

      {view === "open-gym" ? (
        <OpenGymPanel coaches={coaches} branches={branches} />
      ) : (
        <div className="bg-card rounded-xl border border-border overflow-hidden">
          <div className="p-4 sm:p-6 border-b border-border flex flex-col gap-4">
            {view === "list" && (
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex gap-2 flex-wrap" role="group" aria-label="Status">
                  {STATUS_TABS.map((t) => (
                    <button
                      key={t.key}
                      type="button"
                      aria-pressed={status === t.key}
                      onClick={() => {
                        setStatus(t.key);
                        setPage(1);
                      }}
                      className={`px-3 py-1.5 rounded-lg text-xs font-bold border transition ${
                        status === t.key
                          ? "bg-sweat text-black border-sweat"
                          : "bg-sidebar border-border text-muted hover:text-fg"
                      }`}
                    >
                      {t.label}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() => void exportXlsx()}
                  disabled={exporting}
                  className="bg-sidebar border border-border text-fg px-4 py-2 rounded-lg text-sm hover:bg-fg/5 transition flex items-center gap-2 disabled:opacity-60"
                >
                  <i
                    className={`fas ${exporting ? "fa-circle-notch fa-spin" : "fa-file-export"}`}
                    aria-hidden
                  />
                  {exporting ? "Exporting…" : "Export"}
                </button>
              </div>
            )}
            <ClassFiltersBar
              filters={filters}
              onChange={changeFilters}
              coaches={coaches}
              branches={branches}
              classNames={classNames}
              showListFilters={view === "list"}
            />
            {view === "list" && (
              <p className="text-[11px] text-fg flex flex-wrap items-center gap-x-3 gap-y-1">
                <span className="font-bold uppercase tracking-wide text-muted">Lokasi</span>
                {legendBranches.map((b, i) => (
                  <span key={b.id} className="inline-flex items-center gap-1.5">
                    <span
                      className={`w-2 h-2 rounded-full ${BRANCH_COLOR_PALETTE[i % BRANCH_COLOR_PALETTE.length].dot}`}
                      aria-hidden
                    />
                    {branchLabel(b)}
                  </span>
                ))}
              </p>
            )}
          </div>

          {view === "calendar" ? (
            <div className="p-4 sm:p-6">
              <ClassCalendar
                mode={mode}
                anchor={anchor}
                onNavigate={(nextMode, nextAnchor) => {
                  setMode(nextMode);
                  setAnchor(nextAnchor);
                  setPeriodPicked(true);
                }}
                filters={filters}
                onSelect={onView}
                onCreate={canWriteClass ? openCreate : undefined}
                refreshKey={refreshKey}
              />
            </div>
          ) : (
            <>
              <ClassListTable
                rows={list.data?.items ?? null}
                loading={list.loading}
                error={list.error}
                onRetry={list.reload}
                filtered={status !== "all" || hasFilters(filters)}
                sort={sort}
                onSort={(key) => {
                  setSort(toggleSort(sort, key));
                  setPage(1);
                }}
                branchBadgeClass={branchBadgeClass}
                actions={{
                  onView,
                  onWorkout,
                  onEdit,
                  onDuplicate,
                  onCancel,
                  onDelete,
                  busyId,
                }}
              />
              <Pagination
                page={list.data?.page ?? page}
                totalPages={list.data?.totalPages ?? 1}
                totalItems={list.data?.totalItems ?? 0}
                loading={list.loading}
                onChange={setPage}
                label="classes"
              />
            </>
          )}
        </div>
      )}

      <CreateClassModal
        open={dialog?.kind === "create"}
        onClose={closeDialog}
        initialValues={dialog?.kind === "create" ? dialog.values : undefined}
        trainerOptions={coaches}
        allowRecurrence
        onSubmit={createClass}
      />
      <CreateClassModal
        open={dialog?.kind === "duplicate"}
        onClose={closeDialog}
        title="Duplicate Class"
        initialValues={dialog?.kind === "duplicate" ? dialog.values : undefined}
        initialRecurrence={dialog?.kind === "duplicate" ? dialog.recurrence : undefined}
        focusStartTime
        trainerOptions={coaches}
        allowRecurrence
        onSubmit={createClass}
      />

      {dialog?.kind === "edit" && (
        <EditClassModal
          key={dialog.cls.id}
          cls={dialog.cls}
          onClose={closeDialog}
          trainerOptions={coaches}
          onSuccess={(message) => {
            if (message) setNotice(message);
            toast.success(message ? "Recurring class updated." : "Class updated.", message);
            refresh();
          }}
          onManageWorkout={onWorkout}
        />
      )}

      {dialog?.kind === "workout" && (
        <WorkoutFormModal
          open
          onClose={closeDialog}
          workout={dialog.workout}
          classes={[toClassSchedule(dialog.cls)]}
          defaultClassScheduleId={dialog.cls.id}
          onSubmit={(values) => saveWorkout(dialog.workout, values)}
        />
      )}

      {dialog?.kind === "detail" && (
        <ClassDetailModal
          cls={dialog.cls}
          onClose={closeDialog}
          onChanged={refresh}
          onDuplicate={onDuplicate}
          onEdit={onEdit}
          onCancelClass={onCancel}
          onDelete={onDelete}
          onManageWorkout={onWorkout}
        />
      )}

      {dialog?.kind === "cancel" && (
        <CancelClassDialog cls={dialog.cls} onClose={closeDialog} onCancelled={refresh} />
      )}
      {dialog?.kind === "delete" && (
        <DeleteClassDialog
          cls={dialog.cls}
          onClose={closeDialog}
          onDeleted={() => {
            toast.success("Class deleted.");
            refresh();
          }}
          onCancelInstead={(cls) => setDialog({ kind: "cancel", cls })}
        />
      )}
      {dialog?.kind === "cancel-day" && (
        <CancelDayDialog
          initialDate={
            view === "calendar" ? anchor : filters.startDate || todayInJakarta()
          }
          initialBranchId={filters.branchId}
          branches={branches}
          onClose={closeDialog}
          onCancelled={refresh}
        />
      )}
    </>
  );
}

"use client";

import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import { inputClass } from "@/components/ui/field";
import {
  formatDate,
  formatTime,
  timeNowInJakarta,
  todayInJakarta,
} from "@/lib/format";
import {
  searchOccurrences,
  splitOccurrences,
  weekdayShort,
  type ClassOccurrence,
} from "@/lib/workout-occurrences";

/**
 * The searchable class picker on the workout form.
 *
 * Separate from `ui/searchable-select`, which other modules share: this one
 * searches several fields, groups upcoming and past classes, and draws a long
 * list in steps.
 */

/** Rows drawn at first, and added each time the list is scrolled to its end. */
const STEP = 50;

type Props = {
  id: string;
  /** The linked occurrence's id, or blank when not linked. */
  value: string;
  onChange: (id: string) => void;
  occurrences: ClassOccurrence[];
  /** The linked occurrence, which may be missing from `occurrences`. */
  selected: ClassOccurrence | null;
  loading?: boolean;
  error?: string | null;
  onRetry?: () => void;
  invalid?: boolean;
};

export function WorkoutClassPicker(props: Props) {
  const { id, value, selected, loading, invalid } = props;
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    function onPointerDown(e: MouseEvent) {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener("mousedown", onPointerDown);
    return () => document.removeEventListener("mousedown", onPointerDown);
  }, [open]);

  function close() {
    setOpen(false);
    buttonRef.current?.focus();
  }

  return (
    <div
      ref={rootRef}
      className="relative"
      onBlur={(e) => {
        // Tabbing out closes the list; focus moving within it does not.
        if (e.relatedTarget && !e.currentTarget.contains(e.relatedTarget)) {
          setOpen(false);
        }
      }}
    >
      <button
        ref={buttonRef}
        id={id}
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-haspopup="listbox"
        aria-expanded={open}
        className={`${inputClass(invalid)} flex items-center justify-between gap-3 text-left`}
      >
        <span className="truncate">
          {selected
            ? occurrenceLabel(selected)
            : value
              ? "Currently linked class"
              : "Not linked to a class"}
        </span>
        <i
          className={`fas ${
            loading ? "fa-circle-notch fa-spin" : "fa-chevron-down"
          } text-muted text-xs shrink-0`}
          aria-hidden
        />
      </button>

      {open ? <PickerPanel {...props} onClose={close} /> : null}
    </div>
  );
}

/** Mounted only while open, so every opening starts with a blank search. */
function PickerPanel({
  id,
  value,
  onChange,
  occurrences,
  loading,
  error,
  onRetry,
  onClose,
}: Props & { onClose: () => void }) {
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const [limit, setLimit] = useState(STEP);
  const listRef = useRef<HTMLDivElement>(null);

  const groups = useMemo(
    () =>
      splitOccurrences(occurrences, {
        date: todayInJakarta(),
        time: timeNowInJakarta(),
      }),
    [occurrences]
  );

  const { matches, upcomingCount } = useMemo(() => {
    const upcoming = searchOccurrences(groups.upcoming, query);
    const past = searchOccurrences(groups.past, query);
    return {
      matches: [...upcoming, ...past],
      upcomingCount: upcoming.length,
    };
  }, [groups, query]);

  // "Not linked" is the first row, and steps aside while searching.
  const offset = query.trim() ? 0 : 1;
  const visible = matches.slice(0, limit);
  const lastIndex = offset + matches.length - 1;
  const optionId = (index: number) => `${id}-option-${index}`;

  useEffect(() => {
    listRef.current
      ?.querySelector('[data-active="true"]')
      ?.scrollIntoView({ block: "nearest" });
  }, [active]);

  function choose(nextId: string) {
    onChange(nextId);
    onClose();
  }

  function moveTo(index: number) {
    const next = Math.max(0, Math.min(index, lastIndex));
    setActive(next);
    if (next - offset >= limit - 1) setLimit((prev) => prev + STEP);
  }

  function onKeyDown(e: KeyboardEvent) {
    if (e.key === "Escape") {
      // Closes the list only; the dialog listens for Escape on the document.
      e.stopPropagation();
      e.nativeEvent.stopImmediatePropagation();
      onClose();
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      moveTo(active + 1);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      moveTo(active - 1);
    } else if (e.key === "Enter" && e.target instanceof HTMLInputElement) {
      // Never let Enter in the search box submit the workout form.
      e.preventDefault();
      if (offset && active === 0) choose("");
      else if (matches[active - offset]) choose(matches[active - offset].id);
    }
  }

  return (
    <div
      onKeyDown={onKeyDown}
      className="absolute z-20 left-0 right-0 mt-1 bg-card border border-border rounded-lg shadow-2xl overflow-hidden"
    >
      <div className="p-2 border-b border-border relative">
        <i
          className="fas fa-search absolute left-5 top-1/2 -translate-y-1/2 text-muted text-sm"
          aria-hidden
        />
        <input
          autoFocus
          type="text"
          role="combobox"
          aria-label="Search class occurrences"
          aria-expanded
          aria-controls={`${id}-list`}
          aria-activedescendant={
            active <= lastIndex ? optionId(active) : undefined
          }
          autoComplete="off"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setActive(0);
            setLimit(STEP);
            listRef.current?.scrollTo({ top: 0 });
          }}
          placeholder="Search class, coach, branch or date (e.g. 4 Dec)"
          className={`${inputClass()} !py-2 !pl-9 text-sm`}
        />
      </div>

      <div
        ref={listRef}
        id={`${id}-list`}
        role="listbox"
        aria-label="Class occurrences"
        className="max-h-72 overflow-y-auto"
        onScroll={(e) => {
          const el = e.currentTarget;
          if (
            limit < matches.length &&
            el.scrollTop + el.clientHeight > el.scrollHeight - 120
          ) {
            setLimit((prev) => prev + STEP);
          }
        }}
      >
        {offset ? (
          <Option
            id={optionId(0)}
            active={active === 0}
            selected={!value}
            onHover={() => setActive(0)}
            onChoose={() => choose("")}
          >
            <span className="text-sm text-fg-soft">Not linked to a class</span>
          </Option>
        ) : null}

        {visible.map((occurrence, i) => {
          const index = i + offset;
          return (
            <div key={occurrence.id} role="presentation">
              {i === 0 && upcomingCount > 0 ? (
                <GroupHeading>Upcoming</GroupHeading>
              ) : null}
              {i === upcomingCount ? (
                <GroupHeading>Past</GroupHeading>
              ) : null}
              <Option
                id={optionId(index)}
                active={active === index}
                selected={occurrence.id === value}
                onHover={() => setActive(index)}
                onChoose={() => choose(occurrence.id)}
              >
                <span className="flex items-center gap-2 min-w-0">
                  <span className="text-sm font-medium text-fg truncate">
                    {occurrence.className}
                  </span>
                  {occurrence.isCancelled ? (
                    <span className="text-xs text-danger shrink-0">
                      Cancelled
                    </span>
                  ) : occurrence.workoutId ? (
                    <span className="text-xs text-warning shrink-0">
                      Has a workout
                    </span>
                  ) : null}
                </span>
                <span className="block text-xs text-muted mt-0.5 truncate">
                  {weekdayShort(occurrence.classDate)},{" "}
                  {formatDate(occurrence.classDate)} •{" "}
                  {formatTime(occurrence.startTime)}
                  {occurrence.coachName ? ` • ${occurrence.coachName}` : ""}
                  {occurrence.branchName ? ` • ${occurrence.branchName}` : ""}
                </span>
              </Option>
            </div>
          );
        })}

        {error ? (
          <p className="px-4 py-4 text-sm text-danger" role="alert">
            Could not load classes. {error}
            {onRetry ? (
              <button
                type="button"
                onClick={onRetry}
                className="ml-2 underline text-fg"
              >
                Try again
              </button>
            ) : null}
          </p>
        ) : loading && !occurrences.length ? (
          <p className="px-4 py-4 text-sm text-muted">Loading classes…</p>
        ) : !matches.length ? (
          <p className="px-4 py-4 text-sm text-muted">
            {query.trim()
              ? `No classes match “${query.trim()}”.`
              : "No classes have been scheduled yet."}
          </p>
        ) : null}
      </div>
    </div>
  );
}

function GroupHeading({ children }: { children: string }) {
  return (
    <p
      role="presentation"
      className="px-4 py-1.5 bg-sidebar text-xs font-bold uppercase text-muted"
    >
      {children}
    </p>
  );
}

function Option({
  id,
  active,
  selected,
  onHover,
  onChoose,
  children,
}: {
  id: string;
  active: boolean;
  selected: boolean;
  onHover: () => void;
  onChoose: () => void;
  children: ReactNode;
}) {
  return (
    <div
      id={id}
      role="option"
      aria-selected={selected}
      data-active={active}
      onMouseMove={active ? undefined : onHover}
      // Keeps focus in the search box, so the click is not lost to a blur.
      onMouseDown={(e) => e.preventDefault()}
      onClick={onChoose}
      className={`px-4 py-2 cursor-pointer border-l-2 ${
        selected ? "border-sweat bg-sweat/10" : "border-transparent"
      } ${active ? "bg-fg/10" : ""}`}
    >
      {children}
    </div>
  );
}

function occurrenceLabel(occurrence: ClassOccurrence): string {
  return [
    formatDate(occurrence.classDate),
    formatTime(occurrence.startTime),
    occurrence.className,
    occurrence.branchName,
  ]
    .filter(Boolean)
    .join(" • ");
}

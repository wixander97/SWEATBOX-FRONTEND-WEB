"use client";

import { useState, type ReactNode } from "react";

import { SearchBox } from "@/components/admin/loyalty/search-box";
import { SELECT_CLASS } from "@/components/admin/staff-leaves/leave-shared";
import { branchLabel, type Branch } from "@/lib/api/branches";
import { NO_FILTERS, hasFilters, type ClassFilters } from "@/lib/classes/schedule";

function FilterField({
  label,
  htmlFor,
  children,
}: {
  label: string;
  htmlFor: string;
  children: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-1.5 min-w-0">
      <label htmlFor={htmlFor} className="text-xs uppercase font-bold text-muted">
        {label}
      </label>
      {children}
    </div>
  );
}

/**
 * The filters above both views. Search and the date range belong to the list;
 * the calendar picks its dates by navigating instead.
 */
export function ClassFiltersBar({
  filters,
  onChange,
  coaches,
  branches,
  classNames,
  showListFilters,
}: {
  filters: ClassFilters;
  onChange: (filters: ClassFilters) => void;
  coaches: Array<{ id: string; name: string }>;
  branches: Branch[];
  classNames: string[];
  showListFilters: boolean;
}) {
  /** Remounts the search box when it is cleared from outside. */
  const [searchKey, setSearchKey] = useState(0);
  const set = (patch: Partial<ClassFilters>) => onChange({ ...filters, ...patch });
  const active = hasFilters(
    showListFilters ? filters : { ...filters, search: "", startDate: "", endDate: "" }
  );
  const dateClass = `${SELECT_CLASS} [color-scheme:dark]`;

  return (
    <div className="flex flex-wrap items-end gap-3">
      {showListFilters && (
        <>
          <SearchBox
            key={searchKey}
            placeholder="Search class schedules..."
            initialValue={filters.search}
            onSearch={(search) => set({ search })}
          />
          <FilterField label="From" htmlFor="class-filter-from">
            <input
              id="class-filter-from"
              type="date"
              value={filters.startDate}
              max={filters.endDate || undefined}
              onChange={(e) => set({ startDate: e.target.value })}
              className={dateClass}
            />
          </FilterField>
          <FilterField label="To" htmlFor="class-filter-to">
            <input
              id="class-filter-to"
              type="date"
              value={filters.endDate}
              min={filters.startDate || undefined}
              onChange={(e) => set({ endDate: e.target.value })}
              className={dateClass}
            />
          </FilterField>
        </>
      )}
      <FilterField label="Coach" htmlFor="class-filter-coach">
        <select
          id="class-filter-coach"
          value={filters.coachId}
          onChange={(e) => set({ coachId: e.target.value })}
          className={SELECT_CLASS}
        >
          <option value="">All coaches</option>
          {coaches.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
      </FilterField>
      <FilterField label="Class" htmlFor="class-filter-class">
        <select
          id="class-filter-class"
          value={filters.className}
          onChange={(e) => set({ className: e.target.value })}
          className={SELECT_CLASS}
        >
          <option value="">All classes</option>
          {classNames.map((name) => (
            <option key={name} value={name}>
              {name}
            </option>
          ))}
        </select>
      </FilterField>
      <FilterField label="Location" htmlFor="class-filter-location">
        <select
          id="class-filter-location"
          value={filters.branchId}
          onChange={(e) => set({ branchId: e.target.value })}
          className={SELECT_CLASS}
        >
          <option value="">All locations</option>
          {branches.map((b) => (
            <option key={b.id} value={b.id}>
              {branchLabel(b)}
            </option>
          ))}
        </select>
      </FilterField>
      {active && (
        <button
          type="button"
          onClick={() => {
            setSearchKey((k) => k + 1);
            onChange(NO_FILTERS);
          }}
          className="text-xs text-muted hover:text-fg underline py-2"
        >
          Clear filters
        </button>
      )}
    </div>
  );
}

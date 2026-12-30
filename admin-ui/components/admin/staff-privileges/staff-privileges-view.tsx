"use client";

import { useState } from "react";

import { PrivilegesTab } from "./privileges-tab";
import { RedemptionsTab } from "./redemptions-tab";

const TABS = [
  { id: "Staff", label: "Staff", icon: "fa-user-tie" },
  { id: "Coach", label: "Coaches", icon: "fa-dumbbell" },
  { id: "history", label: "Redemption History", icon: "fa-clock-rotate-left" },
] as const;

type TabId = (typeof TABS)[number]["id"];

/** Special drop-in prices for Staff and Coach users. Super Admin and Admin. */
export function StaffPrivilegesView() {
  const [tab, setTab] = useState<TabId>("Staff");

  return (
    <div className="bg-card rounded-xl border border-border p-4 sm:p-6">
      <div
        role="tablist"
        aria-label="Staff and coach pricing sections"
        data-help-target="staff-privileges-tabs"
        className="flex w-fit max-w-full overflow-x-auto bg-sidebar border border-border rounded-lg p-1 gap-1 mb-6"
      >
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            id={`privilege-tab-${t.id}`}
            aria-controls="privilege-tabpanel"
            aria-selected={tab === t.id}
            onClick={() => setTab(t.id)}
            className={`shrink-0 px-3 py-1.5 rounded-md text-sm transition inline-flex items-center gap-2 whitespace-nowrap ${
              tab === t.id ? "bg-sweat text-black font-bold" : "text-muted hover:text-fg"
            }`}
          >
            <i className={`fas ${t.icon}`} aria-hidden />
            {t.label}
          </button>
        ))}
      </div>
      <div role="tabpanel" id="privilege-tabpanel" aria-labelledby={`privilege-tab-${tab}`}>
        {tab === "history" ? <RedemptionsTab /> : <PrivilegesTab key={tab} role={tab} />}
      </div>
    </div>
  );
}

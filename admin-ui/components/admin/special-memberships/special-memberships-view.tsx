"use client";

import { useState } from "react";

import { FoundersTab } from "./founders-tab";
import { ShareholdersTab } from "./shareholders-tab";
import { VouchersTab } from "./vouchers-tab";

const TABS = [
  { id: "founders", label: "Founders", icon: "fa-crown" },
  { id: "shareholders", label: "Shareholders", icon: "fa-handshake" },
  { id: "vouchers", label: "Vouchers", icon: "fa-ticket" },
] as const;

type TabId = (typeof TABS)[number]["id"];

/** Founder and Shareholder administration. Super Admin only. */
export function SpecialMembershipsView() {
  const [tab, setTab] = useState<TabId>("founders");

  return (
    <div className="bg-card rounded-xl border border-border p-4 sm:p-6">
      <div
        role="tablist"
        aria-label="Special membership sections"
        data-help-target="special-memberships-tabs"
        className="flex w-fit max-w-full overflow-x-auto bg-sidebar border border-border rounded-lg p-1 gap-1 mb-6"
      >
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            id={`special-tab-${t.id}`}
            aria-controls="special-tabpanel"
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
      <div role="tabpanel" id="special-tabpanel" aria-labelledby={`special-tab-${tab}`}>
        {tab === "founders" ? <FoundersTab /> : null}
        {tab === "shareholders" ? <ShareholdersTab /> : null}
        {tab === "vouchers" ? <VouchersTab /> : null}
      </div>
    </div>
  );
}

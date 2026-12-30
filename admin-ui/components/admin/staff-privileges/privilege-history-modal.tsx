"use client";

import { useCallback } from "react";

import { useLoad } from "@/components/admin/staff-leaves/leave-shared";
import { Modal } from "@/components/ui/modal";
import {
  listPrivilegeChanges,
  listPrivilegeRedemptions,
  type StaffPrivilege,
} from "@/lib/api/staff-privileges";
import { jakartaDateTime } from "@/lib/jakarta-time";
import { RedemptionTable } from "./redemptions-tab";

/** One privilege's redemptions, and who changed it. */
export function PrivilegeHistoryModal({
  privilege,
  onClose,
}: {
  privilege: StaffPrivilege;
  onClose: () => void;
}) {
  const loadUses = useCallback(() => listPrivilegeRedemptions(privilege.id), [privilege.id]);
  const loadChanges = useCallback(() => listPrivilegeChanges(privilege.id), [privilege.id]);
  const uses = useLoad(loadUses, "Failed to load the redemption history");
  const changes = useLoad(loadChanges, "Failed to load the change log");

  return (
    <Modal
      open
      size="xl"
      onClose={onClose}
      title="Privilege History"
      subtitle={`${privilege.userName} · books as ${privilege.memberName}`}
    >
      <div className="space-y-6">
        <RedemptionTable
          rows={uses.data}
          error={uses.error}
          loading={uses.loading}
          onRetry={uses.reload}
        />
        <section>
          <h4 className="text-sm font-bold text-fg mb-2">Changes</h4>
          {changes.error ? (
            <p role="alert" className="text-sm text-danger">
              {changes.error}
            </p>
          ) : !changes.data ? (
            <p className="text-sm text-muted">Loading…</p>
          ) : (
            <ul className="divide-y divide-border rounded-lg border border-border">
              {changes.data.map((c, i) => (
                <li key={`${c.changedAt}-${i}`} className="px-4 py-3 text-sm">
                  <span className="block text-fg">{c.reason}</span>
                  <span className="block text-xs text-muted">
                    {jakartaDateTime(c.changedAt)} · {c.changedByName}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </Modal>
  );
}

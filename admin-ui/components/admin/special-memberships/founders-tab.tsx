"use client";

import { useState, type FormEvent } from "react";

import { useLoad } from "@/components/admin/staff-leaves/leave-shared";
import { Field, FormError, InfoNote, inputClass } from "@/components/ui/field";
import { Modal, SecondaryButton, SubmitButton } from "@/components/ui/modal";
import { useToast } from "@/components/ui/toast";
import { branchLabel, listBranches } from "@/lib/api/branches";
import { errorMessageOf } from "@/lib/api/http";
import {
  assignFounder,
  listFounders,
  revokeFounder,
  type Founder,
} from "@/lib/api/special-memberships";
import { jakartaDate } from "@/lib/jakarta-time";
import { NEVER_EXPIRES_LABEL } from "@/lib/membership-display";
import { DataTable, MemberCell, MemberPicker, TabHeader, type PickedMember } from "./shared";

const loadFounders = () => listFounders();
const loadBranches = () => listBranches();

export function FoundersTab() {
  const toast = useToast();
  const { data, error, loading, reload } = useLoad(loadFounders, "Failed to load founders");
  const [assigning, setAssigning] = useState(false);
  const [revoking, setRevoking] = useState<Founder | null>(null);

  return (
    <>
      <TabHeader
        title="Founder Membership"
        action={{
          label: "Assign Founder",
          onClick: () => setAssigning(true),
          helpTarget: "founder-assign",
        }}
      >
        Free, unlimited classes, never expires and valid at every club. It is never shown in
        the catalogue or sold. Founders use the customer app and book like any other member,
        without paying or spending credits.
      </TabHeader>
      <DataTable
        columns={["Member", "Home Club", "Since", "Expiry", ""]}
        rows={data}
        error={error}
        loading={loading}
        onRetry={reload}
        empty="No founders yet"
        renderRow={(f) => (
          <tr key={f.memberId}>
            <MemberCell name={f.memberName} code={f.memberCode} email={f.email} />
            <td className="px-4 py-3">{f.branchName || "-"}</td>
            <td className="px-4 py-3">{jakartaDate(f.since)}</td>
            <td className="px-4 py-3">{NEVER_EXPIRES_LABEL}</td>
            <td className="px-4 py-3 text-right">
              <button
                type="button"
                onClick={() => setRevoking(f)}
                aria-label={`Revoke Founder Membership of ${f.memberName}`}
                className="text-xs font-bold text-danger"
              >
                Revoke
              </button>
            </td>
          </tr>
        )}
      />

      {assigning && (
        <AssignFounderModal
          onClose={() => setAssigning(false)}
          onAssigned={(name) => {
            toast.success("Founder Membership assigned.", name);
            reload();
          }}
        />
      )}
      {revoking && (
        <RevokeFounderModal
          founder={revoking}
          onClose={() => setRevoking(null)}
          onRevoked={() => {
            toast.success("Founder Membership revoked.", revoking.memberName);
            reload();
          }}
        />
      )}
    </>
  );
}

function AssignFounderModal({
  onClose,
  onAssigned,
}: {
  onClose: () => void;
  onAssigned: (memberName: string) => void;
}) {
  const { data: branches } = useLoad(loadBranches, "Failed to load branches");
  const [member, setMember] = useState<PickedMember | null>(null);
  const [branchId, setBranchId] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    if (!member) {
      setError("Choose a member first.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      await assignFounder({ memberId: member.id, ...(branchId ? { branchId } : {}) });
      onAssigned(member.name);
      onClose();
    } catch (err) {
      setError(errorMessageOf(err, "Failed to assign the membership"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal open onClose={onClose} busy={busy} title="Assign Founder Membership">
      <form onSubmit={submit} className="space-y-4">
        <InfoNote>
          The member gets free, unlimited access at every club with no expiry date. Their
          current membership is replaced. No payment is taken.
        </InfoNote>
        <Field label="Member" htmlFor="founder-member" required>
          <MemberPicker id="founder-member" value={member} onChange={setMember} />
        </Field>
        <Field
          label="Home club"
          htmlFor="founder-branch"
          hint="Optional. Leave it to keep the member's current home club."
        >
          <select
            id="founder-branch"
            value={branchId}
            onChange={(e) => setBranchId(e.target.value)}
            className={inputClass()}
          >
            <option value="">Keep current</option>
            {(branches ?? []).map((b) => (
              <option key={b.id} value={b.id}>
                {branchLabel(b)}
              </option>
            ))}
          </select>
        </Field>
        <FormError message={error} />
        <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-3">
          <SecondaryButton onClick={onClose} disabled={busy}>
            Cancel
          </SecondaryButton>
          <SubmitButton submitting={busy}>Assign</SubmitButton>
        </div>
      </form>
    </Modal>
  );
}

function RevokeFounderModal({
  founder,
  onClose,
  onRevoked,
}: {
  founder: Founder;
  onClose: () => void;
  onRevoked: () => void;
}) {
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    if (!reason.trim()) {
      setError("Enter a reason.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      await revokeFounder(founder.memberId, reason.trim());
      onRevoked();
      onClose();
    } catch (err) {
      setError(errorMessageOf(err, "Failed to revoke the membership"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      open
      onClose={onClose}
      busy={busy}
      title="Revoke Founder Membership"
      subtitle={founder.memberName}
    >
      <form onSubmit={submit} className="space-y-4">
        <p className="text-sm text-fg-soft">
          The member loses unlimited access. Their account and booking history stay.
        </p>
        <Field label="Reason" htmlFor="founder-reason" required>
          <textarea
            id="founder-reason"
            rows={2}
            maxLength={500}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            className={inputClass()}
          />
        </Field>
        <FormError message={error} />
        <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-3">
          <SecondaryButton onClick={onClose} disabled={busy}>
            Cancel
          </SecondaryButton>
          <SubmitButton submitting={busy}>Revoke</SubmitButton>
        </div>
      </form>
    </Modal>
  );
}

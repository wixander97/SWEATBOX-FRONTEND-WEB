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
import {
  ALL_CLUBS_LABEL,
  NEVER_EXPIRES_LABEL,
  homeClubChoiceProblem,
  keepHomeClubLabel,
} from "@/lib/membership-display";
import { DataTable, MemberCell, MemberPicker, TabHeader, type PickedMember } from "./shared";

const loadFounders = () => listFounders();
const loadBranches = () => listBranches();

export function FoundersTab() {
  const toast = useToast();
  const { data, error, loading, reload } = useLoad(loadFounders, "Failed to load founders");
  const [assigning, setAssigning] = useState(false);
  const [moving, setMoving] = useState<Founder | null>(null);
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
        Free, unlimited classes, never expires and valid at every active club, whichever one is
        the home club. It is never shown in
        the catalogue or sold. Founders use the customer app and book like any other member,
        without paying or spending credits.
      </TabHeader>
      <DataTable
        columns={["Member", "Home Club", "Access", "Since", "Expiry", ""]}
        rows={data}
        error={error}
        loading={loading}
        onRetry={reload}
        empty="No founders yet"
        renderRow={(f) => (
          <tr key={f.memberId}>
            <MemberCell name={f.memberName} code={f.memberCode} email={f.email} />
            <td className="px-4 py-3">{f.branchName || "-"}</td>
            <td className="px-4 py-3">{ALL_CLUBS_LABEL}</td>
            <td className="px-4 py-3">{jakartaDate(f.since)}</td>
            <td className="px-4 py-3">{NEVER_EXPIRES_LABEL}</td>
            <td className="px-4 py-3 text-right whitespace-nowrap">
              <button
                type="button"
                onClick={() => setMoving(f)}
                aria-label={`Change the home club of ${f.memberName}`}
                className="text-xs font-bold text-accent-ink mr-4"
              >
                Change home club
              </button>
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
      {moving && (
        <AssignFounderModal
          founder={moving}
          onClose={() => setMoving(null)}
          onAssigned={(name) => {
            toast.success("Home club changed.", name);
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

/** Assigns the membership or, given a `founder`, moves their home club. */
function AssignFounderModal({
  founder,
  onClose,
  onAssigned,
}: {
  founder?: Founder;
  onClose: () => void;
  onAssigned: (memberName: string) => void;
}) {
  const {
    data: branches,
    error: branchesError,
    loading: branchesLoading,
    reload: reloadBranches,
  } = useLoad(loadBranches, "Failed to load branches");
  const [member, setMember] = useState<PickedMember | null>(
    founder
      ? {
          id: founder.memberId,
          name: founder.memberName,
          code: founder.memberCode ?? "",
          homeClubId: founder.branchId,
          homeClubName: founder.branchName,
        }
      : null
  );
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
    const problem = homeClubChoiceProblem(member, branchId, Boolean(founder));
    if (problem) {
      setError(problem);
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
    <Modal
      open
      onClose={onClose}
      busy={busy}
      title={founder ? "Change Home Club" : "Assign Founder Membership"}
      subtitle={founder?.memberName}
    >
      <form onSubmit={submit} className="space-y-4">
        <InfoNote>
          {founder
            ? "Only the home club changes. The member keeps free, unlimited access at every club."
            : "The member gets free, unlimited access at every club with no expiry date. Their current membership is replaced, including one held at another club. No payment is taken."}
        </InfoNote>
        {!founder && (
          <Field label="Member" htmlFor="founder-member" required>
            <MemberPicker
              id="founder-member"
              value={member}
              onChange={(picked) => {
                setMember(picked);
                setBranchId("");
                setError("");
              }}
            />
          </Field>
        )}
        <Field
          label="Home club"
          htmlFor="founder-branch"
          required
          error={branchesError}
          hint="One home club per member. It does not limit where they can train."
        >
          <select
            id="founder-branch"
            value={branchId}
            onChange={(e) => setBranchId(e.target.value)}
            disabled={branchesLoading}
            className={inputClass()}
          >
            <option value="">
              {branchesLoading ? "Loading clubs…" : keepHomeClubLabel(member, Boolean(founder))}
            </option>
            {(branches ?? []).map((b) => (
              <option key={b.id} value={b.id}>
                {branchLabel(b)}
              </option>
            ))}
          </select>
        </Field>
        {branchesError && (
          <button
            type="button"
            onClick={reloadBranches}
            className="text-xs font-bold text-accent-ink"
          >
            Load clubs again
          </button>
        )}
        <FormError message={error} />
        <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-3">
          <SecondaryButton onClick={onClose} disabled={busy}>
            Cancel
          </SecondaryButton>
          <SubmitButton submitting={busy}>{founder ? "Save" : "Assign"}</SubmitButton>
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

"use client";

import { useState, type FormEvent } from "react";

import { useLoad } from "@/components/admin/staff-leaves/leave-shared";
import { Badge } from "@/components/ui/badge";
import { Field, FormError, InfoNote, inputClass } from "@/components/ui/field";
import { ConfirmDialog, Modal, SecondaryButton, SubmitButton } from "@/components/ui/modal";
import { useToast } from "@/components/ui/toast";
import { errorMessageOf } from "@/lib/api/http";
import {
  addShareholder,
  listShareholders,
  removeShareholder,
  type Shareholder,
} from "@/lib/api/special-memberships";
import { jakartaDate } from "@/lib/jakarta-time";
import { NEVER_EXPIRES_LABEL } from "@/lib/membership-display";
import { DataTable, MemberCell, MemberPicker, TabHeader, type PickedMember } from "./shared";

const loadShareholders = () => listShareholders();

export function ShareholdersTab() {
  const toast = useToast();
  const { data, error, loading, reload } = useLoad(
    loadShareholders,
    "Failed to load shareholders"
  );
  const [adding, setAdding] = useState(false);
  const [removing, setRemoving] = useState<Shareholder | null>(null);
  const [busy, setBusy] = useState(false);
  const [removeError, setRemoveError] = useState("");

  async function confirmRemove() {
    if (!removing || busy) return;
    setBusy(true);
    setRemoveError("");
    try {
      await removeShareholder(removing.memberId);
      toast.success("Shareholder removed.", removing.memberName);
      setRemoving(null);
      reload();
    } catch (err) {
      setRemoveError(errorMessageOf(err, "Failed to remove the shareholder"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <TabHeader
        title="Shareholder Eligibility"
        action={{
          label: "Add Shareholder",
          onClick: () => setAdding(true),
          helpTarget: "shareholder-add",
        }}
      >
        Only members on this list can see and buy the Shareholder Membership, in the customer
        app or at the POS. Being on the list gives no access by itself: the membership still has
        to be paid for.
      </TabHeader>
      <DataTable
        columns={["Member", "Added", "Note", "Membership", ""]}
        rows={data}
        error={error}
        loading={loading}
        onRetry={reload}
        empty="No shareholders yet"
        renderRow={(s) => (
          <tr key={s.memberId}>
            <MemberCell name={s.memberName} code={s.memberCode} email={s.email} />
            <td className="px-4 py-3">{jakartaDate(s.grantedAt)}</td>
            <td className="px-4 py-3">{s.note || "-"}</td>
            <td className="px-4 py-3">
              <Badge tone={s.membershipActive ? "success" : "neutral"}>
                {s.membershipActive ? "Active" : "Not active"}
              </Badge>
              {(s.membershipExpiry || s.membershipActive) && (
                <span className="block text-xs mt-1">
                  {s.membershipExpiry
                    ? `Until ${jakartaDate(s.membershipExpiry)}`
                    : NEVER_EXPIRES_LABEL}
                </span>
              )}
            </td>
            <td className="px-4 py-3 text-right">
              <button
                type="button"
                onClick={() => {
                  setRemoveError("");
                  setRemoving(s);
                }}
                aria-label={`Remove ${s.memberName} from shareholders`}
                className="text-xs font-bold text-danger"
              >
                Remove
              </button>
            </td>
          </tr>
        )}
      />

      {adding && (
        <AddShareholderModal
          onClose={() => setAdding(false)}
          onAdded={(name) => {
            toast.success("Shareholder added.", name);
            reload();
          }}
        />
      )}
      <ConfirmDialog
        open={removing !== null}
        destructive
        busy={busy}
        title="Remove this shareholder?"
        confirmLabel="Remove"
        message={
          <div className="space-y-3">
            <p>
              <strong className="text-fg">{removing?.memberName}</strong> can no longer buy or
              renew the Shareholder Membership or use a shareholder voucher.
            </p>
            <FormError message={removeError} />
          </div>
        }
        onConfirm={() => void confirmRemove()}
        onCancel={() => setRemoving(null)}
      />
    </>
  );
}

function AddShareholderModal({
  onClose,
  onAdded,
}: {
  onClose: () => void;
  onAdded: (memberName: string) => void;
}) {
  const [member, setMember] = useState<PickedMember | null>(null);
  const [note, setNote] = useState("");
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
      await addShareholder({
        memberId: member.id,
        ...(note.trim() ? { note: note.trim() } : {}),
      });
      onAdded(member.name);
      onClose();
    } catch (err) {
      setError(errorMessageOf(err, "Failed to add the shareholder"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal open onClose={onClose} busy={busy} title="Add Shareholder">
      <form onSubmit={submit} className="space-y-4">
        <InfoNote>
          This only makes the offer available. The member buys the membership in the customer
          app, or the front desk sells it at the POS.
        </InfoNote>
        <Field label="Member" htmlFor="shareholder-member" required>
          <MemberPicker id="shareholder-member" value={member} onChange={setMember} />
        </Field>
        <Field label="Note" htmlFor="shareholder-note">
          <input
            id="shareholder-note"
            value={note}
            maxLength={200}
            onChange={(e) => setNote(e.target.value)}
            className={inputClass()}
          />
        </Field>
        <FormError message={error} />
        <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-3">
          <SecondaryButton onClick={onClose} disabled={busy}>
            Cancel
          </SecondaryButton>
          <SubmitButton submitting={busy}>Add</SubmitButton>
        </div>
      </form>
    </Modal>
  );
}

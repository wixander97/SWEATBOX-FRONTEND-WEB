"use client";

import { useState, type FormEvent } from "react";

import { MemberPicker, type PickedMember } from "@/components/admin/special-memberships/shared";
import { useLoad } from "@/components/admin/staff-leaves/leave-shared";
import { Field, FormError, InfoNote, ToggleRow, inputClass } from "@/components/ui/field";
import { Modal, SecondaryButton, SubmitButton } from "@/components/ui/modal";
import { branchLabel, listBranches } from "@/lib/api/branches";
import { errorMessageOf } from "@/lib/api/http";
import {
  createPrivilege,
  listPrivilegeCandidates,
  updatePrivilege,
  type PrivilegePricing,
  type PrivilegeProducts,
  type PrivilegeRole,
  type StaffPrivilege,
} from "@/lib/api/staff-privileges";
import { todayInJakarta } from "@/lib/format";
import { jakartaDateInput, jakartaDayEndUtc } from "@/lib/jakarta-time";
import {
  PRICING_LABEL,
  PRODUCTS_LABEL,
  privilegeForm,
  privilegeTerms,
  type PrivilegeForm,
} from "@/lib/staff-privileges";

const loadCandidates = () => listPrivilegeCandidates();
const loadBranches = () => listBranches();

export function PrivilegeFormModal({
  role,
  privilege,
  onClose,
  onSaved,
}: {
  role: PrivilegeRole;
  /** Set when editing; who holds it cannot change. */
  privilege?: StaffPrivilege;
  onClose: () => void;
  onSaved: (saved: StaffPrivilege) => void;
}) {
  const candidates = useLoad(loadCandidates, "Failed to load staff and coaches");
  const branches = useLoad(loadBranches, "Failed to load branches");
  const people = (candidates.data ?? []).filter((c) => c.role === role);

  const [initial] = useState(() => privilegeForm(privilege, jakartaDateInput(privilege?.expiresAt)));
  const [form, setForm] = useState<PrivilegeForm>(initial);
  const [userId, setUserId] = useState("");
  const [member, setMember] = useState<PickedMember | null>(null);
  const [isActive, setIsActive] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const set = (patch: Partial<PrivilegeForm>) => setForm((f) => ({ ...f, ...patch }));
  const linked = people.find((c) => c.userId === userId && c.memberId);

  function choosePerson(id: string) {
    setUserId(id);
    const person = people.find((c) => c.userId === id);
    setMember(
      person?.memberId
        ? { id: person.memberId, name: person.memberName ?? "", code: person.memberCode ?? "" }
        : null
    );
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    if (!privilege && !userId) {
      setError(`Choose a ${role === "Staff" ? "staff member" : "coach"}.`);
      return;
    }
    if (!privilege && !member) {
      setError("Choose the customer account they book with.");
      return;
    }
    const result = privilegeTerms(form, todayInJakarta(), jakartaDayEndUtc, initial.expires);
    if ("error" in result) {
      setError(result.error);
      return;
    }
    setBusy(true);
    setError("");
    try {
      const saved = privilege
        ? await updatePrivilege(privilege.id, result.terms)
        : await createPrivilege({ ...result.terms, userId, memberId: member!.id, isActive });
      onSaved(saved);
      onClose();
    } catch (err) {
      setError(errorMessageOf(err, "Failed to save the privilege"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      open
      size="lg"
      onClose={onClose}
      busy={busy}
      title={`${privilege ? "Edit" : "Create"} ${role} Privilege`}
      subtitle={
        privilege ? `${privilege.userName} · books as ${privilege.memberName}` : undefined
      }
    >
      <form onSubmit={submit} className="space-y-4">
        {!privilege && (
          <>
            <InfoNote>
              Staff and coach logins cannot book classes. The price goes to the customer account
              this person registered in the customer app, so check that it is really theirs.
            </InfoNote>
            <Field
              label={role === "Staff" ? "Staff member" : "Coach"}
              htmlFor="privilege-user"
              required
              error={candidates.error}
              hint="Only active accounts are listed."
            >
              <select
                id="privilege-user"
                value={userId}
                onChange={(e) => choosePerson(e.target.value)}
                className={inputClass()}
              >
                <option value="">
                  {candidates.data ? `Select ${role.toLowerCase()}` : "Loading…"}
                </option>
                {people.map((c) => (
                  <option key={c.userId} value={c.userId}>
                    {[c.fullName, c.email].filter(Boolean).join(" · ")}
                  </option>
                ))}
              </select>
            </Field>
            <Field
              label="Their customer account"
              htmlFor="privilege-member"
              required
              hint={
                linked
                  ? "Linked by an earlier privilege."
                  : "A new account that never had a membership is switched on so it can book."
              }
            >
              <MemberPicker id="privilege-member" value={member} onChange={setMember} />
            </Field>
          </>
        )}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <Field label="Pricing" htmlFor="privilege-pricing" required>
            <select
              id="privilege-pricing"
              value={form.pricing}
              onChange={(e) => set({ pricing: e.target.value as PrivilegePricing, value: "" })}
              className={inputClass()}
            >
              {(Object.keys(PRICING_LABEL) as PrivilegePricing[]).map((p) => (
                <option key={p} value={p}>
                  {PRICING_LABEL[p]}
                </option>
              ))}
            </select>
          </Field>
          {form.pricing !== "Free" && (
            <Field
              label={form.pricing === "Percentage" ? "Discount (%)" : "Special price (Rp)"}
              htmlFor="privilege-value"
              required
            >
              <input
                id="privilege-value"
                inputMode={form.pricing === "Percentage" ? "decimal" : "numeric"}
                value={form.value}
                onChange={(e) => {
                  const digits = e.target.value.replace(/\D/g, "");
                  set({
                    value:
                      form.pricing === "Percentage"
                        ? e.target.value
                        : digits && Number(digits).toLocaleString("id-ID"),
                  });
                }}
                className={inputClass()}
              />
            </Field>
          )}
          <Field label="Applies to" htmlFor="privilege-products">
            <select
              id="privilege-products"
              value={form.products}
              onChange={(e) => set({ products: e.target.value as PrivilegeProducts })}
              className={inputClass()}
            >
              {(Object.keys(PRODUCTS_LABEL) as PrivilegeProducts[]).map((p) => (
                <option key={p} value={p}>
                  {PRODUCTS_LABEL[p]}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Branch" htmlFor="privilege-branch" error={branches.error}>
            <select
              id="privilege-branch"
              value={form.branchId}
              onChange={(e) => set({ branchId: e.target.value })}
              className={inputClass()}
            >
              <option value="">All branches</option>
              {(branches.data ?? []).map((b) => (
                <option key={b.id} value={b.id}>
                  {branchLabel(b)}
                </option>
              ))}
            </select>
          </Field>
          <Field
            label="Usage limit"
            htmlFor="privilege-limit"
            hint={
              privilege
                ? `${privilege.usedCount} used so far. Blank = no limit.`
                : "Purchases in total. Blank = no limit."
            }
          >
            <input
              id="privilege-limit"
              inputMode="numeric"
              value={form.usageLimit}
              onChange={(e) => set({ usageLimit: e.target.value })}
              className={inputClass()}
            />
          </Field>
          <Field label="Last day valid" htmlFor="privilege-expires" hint="Blank = no expiry.">
            <input
              id="privilege-expires"
              type="date"
              value={form.expires}
              onChange={(e) => set({ expires: e.target.value })}
              className={`[color-scheme:dark] ${inputClass()}`}
            />
          </Field>
        </div>
        <Field label="Note" htmlFor="privilege-note">
          <input
            id="privilege-note"
            value={form.note}
            maxLength={200}
            onChange={(e) => set({ note: e.target.value })}
            className={inputClass()}
          />
        </Field>
        {!privilege && (
          <ToggleRow
            id="privilege-active"
            label="Active"
            description="Turn off to prepare it now and activate it later."
            checked={isActive}
            onChange={setIsActive}
          />
        )}
        <FormError message={error} />
        <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-3">
          <SecondaryButton onClick={onClose} disabled={busy}>
            Cancel
          </SecondaryButton>
          <SubmitButton submitting={busy}>{privilege ? "Save" : "Create"}</SubmitButton>
        </div>
      </form>
    </Modal>
  );
}

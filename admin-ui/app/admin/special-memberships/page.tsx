import { PermissionGuard } from "@/components/admin/role-guard";
import { SpecialMembershipsView } from "@/components/admin/special-memberships/special-memberships-view";

export default function SpecialMembershipsPage() {
  return (
    <PermissionGuard
      permission="specialMembership.manage"
      message="Special Memberships are only available to Super Admin."
    >
      <SpecialMembershipsView />
    </PermissionGuard>
  );
}

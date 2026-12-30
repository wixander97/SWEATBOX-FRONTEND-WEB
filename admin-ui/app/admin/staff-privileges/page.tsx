import { PermissionGuard } from "@/components/admin/role-guard";
import { StaffPrivilegesView } from "@/components/admin/staff-privileges/staff-privileges-view";

export default function StaffPrivilegesPage() {
  return (
    <PermissionGuard
      permission="staffPrivilege.manage"
      message="Staff & Coach Pricing is only available to Super Admin and Admin."
    >
      <StaffPrivilegesView />
    </PermissionGuard>
  );
}

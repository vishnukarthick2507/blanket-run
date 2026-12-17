import type { ReactNode } from "react";
import { RoleGuard } from "@/components/auth/RoleGuard";
import { DashboardShell } from "@/components/layout/DashboardShell";
import { AREA_META } from "@/lib/navigation";

export default function DonorLayout({ children }: { children: ReactNode }) {
  return (
    <RoleGuard allowed={AREA_META.donor.allowedRoles}>
      <DashboardShell area="donor">{children}</DashboardShell>
    </RoleGuard>
  );
}

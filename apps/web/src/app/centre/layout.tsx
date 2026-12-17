import type { ReactNode } from "react";
import { RoleGuard } from "@/components/auth/RoleGuard";
import { DashboardShell } from "@/components/layout/DashboardShell";
import { AREA_META } from "@/lib/navigation";

export default function CentreLayout({ children }: { children: ReactNode }) {
  return (
    <RoleGuard allowed={AREA_META.centre.allowedRoles}>
      <DashboardShell area="centre">{children}</DashboardShell>
    </RoleGuard>
  );
}

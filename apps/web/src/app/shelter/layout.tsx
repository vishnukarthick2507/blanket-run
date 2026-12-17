import type { ReactNode } from "react";
import { RoleGuard } from "@/components/auth/RoleGuard";
import { DashboardShell } from "@/components/layout/DashboardShell";
import { AREA_META } from "@/lib/navigation";

export default function ShelterLayout({ children }: { children: ReactNode }) {
  return (
    <RoleGuard allowed={AREA_META.shelter.allowedRoles}>
      <DashboardShell area="shelter">{children}</DashboardShell>
    </RoleGuard>
  );
}

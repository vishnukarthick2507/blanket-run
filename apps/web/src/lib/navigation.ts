import {
  Building2,
  ClipboardCheck,
  ClipboardList,
  History,
  LayoutDashboard,
  ListChecks,
  Package,
  PlusCircle,
  ScrollText,
  Truck,
  Users,
  Warehouse,
  type LucideIcon,
} from "lucide-react";
import type { Role } from "@/lib/types";

export type Area = "donor" | "centre" | "shelter" | "volunteer" | "admin";

export interface NavItem {
  href: string;
  label: string;
  icon: LucideIcon;
}

export const AREA_META: Record<
  Area,
  { title: string; basePath: string; allowedRoles: Role[]; description: string }
> = {
  donor: {
    title: "Donor dashboard",
    basePath: "/donor",
    allowedRoles: ["DONOR"],
    description:
      "Submit donations and follow each pledge from pickup to delivery.",
  },
  centre: {
    title: "Collection centre",
    basePath: "/centre",
    allowedRoles: ["CENTRE_STAFF", "NGO_ADMIN"],
    description: "Receive, verify, and manage verified stock.",
  },
  shelter: {
    title: "Shelter dashboard",
    basePath: "/shelter",
    allowedRoles: ["SHELTER_STAFF"],
    description: "Request blankets and jackets, and confirm delivery receipts.",
  },
  volunteer: {
    title: "Volunteer dashboard",
    basePath: "/volunteer",
    allowedRoles: ["VOLUNTEER"],
    description: "Claim delivery tasks and record pickup and handover.",
  },
  admin: {
    title: "Platform administration",
    basePath: "/admin",
    allowedRoles: ["PLATFORM_ADMIN"],
    description: "Approve organisations and review platform activity.",
  },
};

export const AREA_NAV: Record<Area, NavItem[]> = {
  donor: [
    { href: "/donor", label: "Overview", icon: LayoutDashboard },
    { href: "/donor/donate", label: "Submit donation", icon: PlusCircle },
    { href: "/donor/donations", label: "My donations", icon: Package },
  ],
  centre: [
    { href: "/centre", label: "Overview", icon: LayoutDashboard },
    {
      href: "/centre/pending",
      label: "Pending donations",
      icon: ClipboardList,
    },
    { href: "/centre/receive", label: "Receive donations", icon: Package },
    { href: "/centre/verify", label: "Verify donations", icon: ClipboardCheck },
    { href: "/centre/inventory", label: "Inventory", icon: Warehouse },
    {
      href: "/centre/inventory/ledger",
      label: "Inventory ledger",
      icon: ScrollText,
    },
  ],
  shelter: [
    { href: "/shelter", label: "Overview", icon: LayoutDashboard },
    {
      href: "/shelter/requests/new",
      label: "Create request",
      icon: PlusCircle,
    },
    { href: "/shelter/requests", label: "My requests", icon: ClipboardList },
    { href: "/shelter/allocations", label: "Allocation tracking", icon: Truck },
    {
      href: "/shelter/receipts",
      label: "Delivery receipts",
      icon: ClipboardCheck,
    },
  ],
  volunteer: [
    { href: "/volunteer", label: "Overview", icon: LayoutDashboard },
    { href: "/volunteer/tasks", label: "Available tasks", icon: ListChecks },
    { href: "/volunteer/assigned", label: "My assigned tasks", icon: Truck },
    { href: "/volunteer/progress", label: "Delivery progress", icon: History },
    {
      href: "/volunteer/confirm",
      label: "Pickup & delivery",
      icon: ClipboardCheck,
    },
  ],
  admin: [
    { href: "/admin", label: "Overview", icon: LayoutDashboard },
    {
      href: "/admin/organisations",
      label: "Organisation approvals",
      icon: Building2,
    },
    { href: "/admin/users", label: "Users & organisations", icon: Users },
    { href: "/admin/audit", label: "Audit history", icon: ScrollText },
  ],
};

export function isNavItemActive(
  pathname: string,
  href: string,
  all: NavItem[],
): boolean {
  const matches = (target: string) =>
    pathname === target || pathname.startsWith(`${target}/`);
  if (!matches(href)) return false;
  // A parent item stays inactive when a more specific sibling item matches.
  const moreSpecific = all.some(
    (item) =>
      item.href !== href &&
      item.href.startsWith(`${href}/`) &&
      matches(item.href),
  );
  return !moreSpecific;
}

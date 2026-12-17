import type { Role } from "@/lib/types";

export interface DemoAccount {
  email: string;
  password: string;
  name: string;
  role: Role;
  home: string;
  description: string;
  orgId?: string;
  centreId?: string;
  centreName?: string;
  shelterId?: string;
  shelterName?: string;
}

/** Fictional development-only accounts. Never used in production. */
export const DEMO_PASSWORD = "warmth2026";

export const DEMO_ACCOUNTS: DemoAccount[] = [
  {
    email: "asha@demo.blanketrun.local",
    password: DEMO_PASSWORD,
    name: "Demo Donor — Asha Rao",
    role: "DONOR",
    home: "/donor",
    description: "Pledge blankets and jackets, then track each donation.",
  },
  {
    email: "karthik@demo.blanketrun.local",
    password: DEMO_PASSWORD,
    name: "Demo Centre Staff — Karthik Subramanian",
    role: "CENTRE_STAFF",
    home: "/centre",
    description:
      "Receive, verify, and manage stock at a demo collection centre.",
    orgId: "org-demo-chennai",
    centreId: "centre-demo-chennai",
    centreName: "Demo Centre — Chennai Central",
  },
  {
    email: "meera@demo.blanketrun.local",
    password: DEMO_PASSWORD,
    name: "Demo Shelter Staff — Meera Nair",
    role: "SHELTER_STAFF",
    home: "/shelter",
    description:
      "Request items and confirm delivery receipts for a demo shelter.",
    orgId: "org-demo-hope",
    shelterId: "org-demo-hope",
    shelterName: "Demo Shelter — Hope Nights",
  },
  {
    email: "ravi@demo.blanketrun.local",
    password: DEMO_PASSWORD,
    name: "Demo Volunteer — Ravi Kumar",
    role: "VOLUNTEER",
    home: "/volunteer",
    description: "Claim open delivery tasks and record pickup and handover.",
  },
  {
    email: "priya@demo.blanketrun.local",
    password: DEMO_PASSWORD,
    name: "Demo Platform Admin — Priya Menon",
    role: "PLATFORM_ADMIN",
    home: "/admin",
    description: "Review organisations, users, and the audit history.",
  },
];

import type { Role } from "@/lib/types";

/** Safe demo metadata sent to client components. Never contains passwords. */
export interface DemoAccountSafe {
  email: string;
  name: string;
  role: Role;
  home: string;
  description: string;
}

/** Demo accounts with passwords — server/internal only. */
export interface DemoAccountFull {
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

/** Safe demo accounts for client consumption. */
export const DEMO_ACCOUNT_SAFE: DemoAccountSafe[] = [
  {
    email: "asha@demo.blanketrun.local",
    name: "Demo Donor — Asha Rao",
    role: "DONOR",
    home: "/donor",
    description: "Pledge blankets and jackets, then track each donation.",
  },
  {
    email: "ravi@demo.blanketrun.local",
    name: "Demo Volunteer — Ravi Kumar",
    role: "VOLUNTEER",
    home: "/volunteer",
    description: "Claim open delivery tasks and record pickup and handover.",
  },
  {
    email: "karthik@demo.blanketrun.local",
    name: "Demo Centre Staff — Karthik Subramanian",
    role: "CENTRE_STAFF",
    home: "/centre",
    description:
      "Receive, verify, and manage stock at a demo collection centre.",
  },
  {
    email: "meera@demo.blanketrun.local",
    name: "Demo Shelter Staff — Meera Nair",
    role: "SHELTER_STAFF",
    home: "/shelter",
    description:
      "Request items and confirm delivery receipts for a demo shelter.",
  },
  {
    email: "priya@demo.blanketrun.local",
    name: "Demo Platform Admin — Priya Menon",
    role: "PLATFORM_ADMIN",
    home: "/admin",
    description: "Review organisations, users, and the audit history.",
  },
  {
    email: "ngo.admin@demo.blanketrun.local",
    name: "Demo NGO Admin — Anika Sharma",
    role: "NGO_ADMIN",
    home: "/donor",
    description: "Manage NGO partnerships and view organisation-level reports.",
  },
];

/** Password used only by server-side mock authentication. Not re-exported to client. */
export const DEMO_PASSWORD = "warmth2026";

/** Full demo accounts with passwords — for test files and server-side use only. */
export const DEMO_ACCOUNTS: DemoAccountFull[] = [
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
    shelterId: "shelter-org-demo-hope",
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
  {
    email: "ngo.admin@demo.blanketrun.local",
    password: DEMO_PASSWORD,
    name: "Demo NGO Admin — Anika Sharma",
    role: "NGO_ADMIN",
    home: "/donor",
    description: "Manage NGO partnerships and view organisation-level reports.",
    orgId: "org-demo-ngo",
  },
];

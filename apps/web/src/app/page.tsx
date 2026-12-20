"use client";

import { useRouter } from "next/navigation";
import {
  HandHeart,
  Truck,
  Building2,
  HeartHandshake,
  Users,
  ShieldCheck,
} from "lucide-react";
import type { Role } from "@/lib/types";
import { ROLE_LABELS } from "@/lib/domain/status";
import { useAuth } from "@/lib/auth/AuthContext";
import { ROLE_HOME } from "@/lib/domain/status";

const ROLE_CARDS: {
  role: Role;
  title: string;
  description: string;
  icon: typeof HandHeart;
}[] = [
  {
    role: "DONOR",
    title: "Donor",
    description: "Pledge blankets and jackets, then track each donation.",
    icon: HandHeart,
  },
  {
    role: "VOLUNTEER",
    title: "Volunteer",
    description: "Claim open delivery tasks and record pickup and handover.",
    icon: Truck,
  },
  {
    role: "CENTRE_STAFF",
    title: "Centre Staff",
    description: "Receive, verify, and manage stock at a collection centre.",
    icon: Building2,
  },
  {
    role: "SHELTER_STAFF",
    title: "Shelter Staff",
    description: "Request items and confirm delivery receipts for a shelter.",
    icon: HeartHandshake,
  },
  {
    role: "NGO_ADMIN",
    title: "NGO Admin",
    description: "Manage NGO partnerships and view organisation-level reports.",
    icon: Users,
  },
  {
    role: "PLATFORM_ADMIN",
    title: "Platform Admin",
    description: "Review organisations, users, and the audit history.",
    icon: ShieldCheck,
  },
];

export default function HomePage() {
  const router = useRouter();
  const { enterDemoRole } = useAuth();

  async function selectRole(role: Role) {
    try {
      const session = await enterDemoRole(role);
      router.push(ROLE_HOME[session.role]);
    } catch {
      // Fallback to login page with demo param.
      router.push(`/login?demo=${role}`);
    }
  }

  return (
    <div className="flex min-h-screen flex-col bg-cream-50">
      <main
        id="main"
        className="flex flex-1 flex-col items-center justify-center px-4 py-16"
      >
        <div className="w-full max-w-5xl">
          <div className="text-center">
            <h1 className="text-4xl font-semibold text-forest-900 sm:text-5xl">
              Welcome to Blanket Run
            </h1>
            <p className="mt-4 text-lg text-ink-700">
              Choose a role to explore the platform.
            </p>
          </div>

          <div className="mt-12 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {ROLE_CARDS.map((card) => {
              const Icon = card.icon;
              return (
                <button
                  key={card.role}
                  type="button"
                  onClick={() => selectRole(card.role)}
                  className="group flex flex-col items-start rounded-2xl border border-cream-200 bg-white p-6 text-left shadow-[var(--shadow-card)] transition-all hover:border-forest-400 hover:shadow-lg focus:outline-none focus:ring-2 focus:ring-forest-500"
                >
                  <span className="flex size-12 items-center justify-center rounded-xl bg-forest-50 text-forest-700 transition-colors group-hover:bg-forest-100">
                    <Icon aria-hidden className="size-6" />
                  </span>
                  <h2 className="mt-4 text-xl font-semibold text-forest-900">
                    {card.title}
                  </h2>
                  <p className="mt-2 text-sm leading-6 text-ink-500">
                    {card.description}
                  </p>
                  <span className="mt-4 text-sm font-semibold text-forest-700 group-hover:underline">
                    Explore demo
                  </span>
                </button>
              );
            })}
          </div>

          <div className="mt-10 text-center text-sm text-ink-500">
            <p>
              Demo mode uses synthetic data only. No real records are affected.
            </p>
            <p className="mt-2">
              Authorised users can{" "}
              <a
                href="/login"
                className="font-semibold text-forest-700 underline decoration-forest-200 underline-offset-4 hover:text-forest-900"
              >
                sign in
              </a>{" "}
              or{" "}
              <a
                href="/register"
                className="font-semibold text-forest-700 underline decoration-forest-200 underline-offset-4 hover:text-forest-900"
              >
                register
              </a>{" "}
              for the real application.
            </p>
          </div>
        </div>
      </main>
    </div>
  );
}

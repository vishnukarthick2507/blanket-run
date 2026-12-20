import { NextResponse } from "next/server";
import { resolveDataSource } from "@/lib/data";
import { DEMO_ACCOUNT_SAFE, DEMO_ACCOUNTS } from "@/lib/auth/demo-accounts";
import type { StoredSession } from "@/lib/auth/storage";

export async function POST(request: Request) {
  // Demo role selection is only available in mock mode. Never in production/API mode.
  if (resolveDataSource() === "api") {
    return NextResponse.json(
      {
        ok: false,
        message: "Demo role selection is not available in API mode.",
      },
      { status: 403 },
    );
  }

  const body = (await request.json().catch(() => ({}))) as { role?: string };
  if (
    !body.role ||
    ![
      "DONOR",
      "VOLUNTEER",
      "CENTRE_STAFF",
      "SHELTER_STAFF",
      "PLATFORM_ADMIN",
      "NGO_ADMIN",
    ].includes(body.role)
  ) {
    return NextResponse.json(
      { ok: false, message: "Valid demo role is required." },
      { status: 400 },
    );
  }

  const safeAccount = DEMO_ACCOUNT_SAFE.find((a) => a.role === body.role);
  if (!safeAccount) {
    return NextResponse.json(
      { ok: false, message: "Unknown demo role." },
      { status: 404 },
    );
  }

  const fullAccount = DEMO_ACCOUNTS.find((a) => a.role === body.role);

  const session: StoredSession = {
    token: "", // token lives in HttpOnly cookie; never in JS
    userId: `user-demo-${body.role.toLowerCase()}`,
    name: safeAccount.name,
    email: safeAccount.email,
    role: safeAccount.role,
    ...(fullAccount?.orgId ? { orgId: fullAccount.orgId } : {}),
    ...(fullAccount?.centreId ? { centreId: fullAccount.centreId } : {}),
    ...(fullAccount?.centreName ? { centreName: fullAccount.centreName } : {}),
    ...(fullAccount?.shelterId ? { shelterId: fullAccount.shelterId } : {}),
    ...(fullAccount?.shelterName
      ? { shelterName: fullAccount.shelterName }
      : {}),
    expiresAt: Date.now() + 30 * 60 * 1000, // 30 minutes
  };

  return NextResponse.json(session);
}

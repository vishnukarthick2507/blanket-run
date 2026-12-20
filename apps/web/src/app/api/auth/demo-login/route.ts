import { NextResponse } from "next/server";
import { resolveDataSource } from "@/lib/data";
import { DEMO_PASSWORD, DEMO_ACCOUNT_SAFE } from "@/lib/auth/demo-accounts";
import type { StoredSession } from "@/lib/auth/storage";

export async function POST(request: Request) {
  // Demo login is only available in mock mode. Never in production/API mode.
  if (resolveDataSource() === "api") {
    return NextResponse.json(
      { ok: false, message: "Demo login is not available in API mode." },
      { status: 403 },
    );
  }

  const body = (await request.json().catch(() => ({}))) as {
    email?: string;
    password?: string;
  };
  if (!body.email || !body.password) {
    return NextResponse.json(
      { ok: false, message: "Email and password are required." },
      { status: 400 },
    );
  }
  if (body.password !== DEMO_PASSWORD) {
    return NextResponse.json(
      { ok: false, message: "Invalid password." },
      { status: 401 },
    );
  }
  const account = DEMO_ACCOUNT_SAFE.find(
    (a) => a.email === body.email!.trim().toLowerCase(),
  );
  if (!account) {
    return NextResponse.json(
      { ok: false, message: "Unknown demo account." },
      { status: 404 },
    );
  }
  const session: StoredSession = {
    token: "", // token lives in HttpOnly cookie; never in JS
    userId: `user-demo-${account.role.toLowerCase()}`,
    name: account.name,
    email: account.email,
    role: account.role,
    expiresAt: Date.now() + 30 * 60 * 1000, // 30 minutes
  };
  return NextResponse.json(session);
}

import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { verifyIdToken } from "@/lib/auth/session-token";

export async function GET() {
  const cookieStore = await cookies();
  const idToken = cookieStore.get("br_access")?.value;
  if (!idToken) {
    return NextResponse.json({ ok: false }, { status: 401 });
  }

  try {
    const payload = await verifyIdToken(idToken);

    return NextResponse.json(
      {
        ok: true,
        userId: payload.userId,
        email: payload.email,
        role: payload.role,
        expiresAt: payload.expiresAt,
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch {
    // Invalid signature, expired token, wrong issuer, wrong audience,
    // or wrong token_use.
    return NextResponse.json({ ok: false }, { status: 401 });
  }
}

export async function DELETE() {
  const response = NextResponse.json({ ok: true });
  response.cookies.delete("br_access");
  response.cookies.delete("br_access_token");
  response.cookies.delete("br_refresh");
  response.headers.set("Cache-Control", "no-store");
  return response;
}

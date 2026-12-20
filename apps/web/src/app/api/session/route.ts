// Server-side session foundation for a future HttpOnly cookie migration.
// This route accepts a token payload and stores it in HttpOnly cookies so
// browser JavaScript cannot read refresh tokens. It is additive: the current
// client still uses localStorage until the full migration is wired.

import { NextResponse } from "next/server";

export async function POST(request: Request) {
  // CSRF guard: only accept requests from the same origin.
  const origin = request.headers.get("origin");
  const host = request.headers.get("host");
  if (origin && host && !origin.includes(host)) {
    return NextResponse.json({ ok: false }, { status: 403 });
  }
  const body = (await request.json().catch(() => ({}))) as {
    token?: string;
    accessToken?: string;
    refreshToken?: string;
    expiresAt?: number;
  };
  const response = NextResponse.json({ ok: true });
  const cookieOptions = {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax" as const,
    path: "/",
  };
  if (body.token) {
    response.cookies.set("br_session", body.token, {
      ...cookieOptions,
      maxAge: 60 * 60,
    });
  }
  if (body.refreshToken) {
    response.cookies.set("br_refresh", body.refreshToken, {
      ...cookieOptions,
      maxAge: 60 * 60 * 24 * 30,
    });
  }
  return response;
}

export async function DELETE() {
  const response = NextResponse.json({ ok: true });
  response.cookies.delete("br_session");
  response.cookies.delete("br_refresh");
  return response;
}

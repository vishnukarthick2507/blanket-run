import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { cognitoRefreshSession } from "@/lib/auth/cognito";
import { fetchSessionScope } from "@/lib/auth/enrich-session";
import type { StoredSession } from "@/lib/auth/storage";

export async function POST() {
  const cookieStore = await cookies();
  const refresh = cookieStore.get("br_refresh")?.value;
  if (!refresh) {
    return NextResponse.json({ ok: false }, { status: 401 });
  }
  const current: StoredSession = {
    token: "",
    userId: "",
    name: "",
    email: "",
    role: "DONOR" as StoredSession["role"],
    refreshToken: refresh,
  };
  try {
    const session = await cognitoRefreshSession(current);
    const scope = session.token ? await fetchSessionScope(session.token) : {};
    const response = NextResponse.json({
      ok: true,
      userId: session.userId,
      name: scope.name ?? session.name,
      email: session.email,
      role: scope.role ?? session.role,
      orgId: scope.orgId ?? session.orgId,
      centreId: scope.centreId ?? session.centreId,
      centreName: scope.centreName ?? session.centreName,
      shelterId: scope.shelterId ?? session.shelterId,
      shelterName: scope.shelterName ?? session.shelterName,
      expiresAt: session.expiresAt,
    });
    const cookieOpts = {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax" as const,
      path: "/",
    };
    if (session.token) {
      response.cookies.set("br_access", session.token, {
        ...cookieOpts,
        maxAge: 60 * 60,
      });
    }
    if (session.accessToken) {
      response.cookies.set("br_access_token", session.accessToken, {
        ...cookieOpts,
        maxAge: 60 * 60,
      });
    }
    if (session.refreshToken) {
      response.cookies.set("br_refresh", session.refreshToken, {
        ...cookieOpts,
        maxAge: 60 * 60 * 24 * 30,
      });
    }
    response.headers.set("Cache-Control", "no-store");
    return response;
  } catch {
    const response = NextResponse.json({ ok: false }, { status: 401 });
    response.cookies.delete("br_access");
    response.cookies.delete("br_access_token");
    response.cookies.delete("br_refresh");
    return response;
  }
}

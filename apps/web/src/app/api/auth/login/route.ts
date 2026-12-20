import { NextResponse } from "next/server";
import { cognitoSignIn } from "@/lib/auth/cognito";
import { fetchSessionScope } from "@/lib/auth/enrich-session";

export async function POST(request: Request) {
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
  try {
    const session = await cognitoSignIn(body.email, body.password);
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
  } catch (err) {
    const message = err instanceof Error ? err.message : "Sign-in failed.";
    return NextResponse.json({ ok: false, message }, { status: 401 });
  }
}

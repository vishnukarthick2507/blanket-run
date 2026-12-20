import { NextResponse } from "next/server";
import { cognitoSignIn } from "@/lib/auth/cognito";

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
    const response = NextResponse.json({
      ok: true,
      userId: session.userId,
      name: session.name,
      email: session.email,
      role: session.role,
      orgId: session.orgId,
      centreId: session.centreId,
      centreName: session.centreName,
      shelterId: session.shelterId,
      shelterName: session.shelterName,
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

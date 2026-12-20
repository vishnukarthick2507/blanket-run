import { NextResponse } from "next/server";
import { cookies } from "next/headers";

const REGION = process.env.NEXT_PUBLIC_COGNITO_REGION ?? "ap-south-1";

export async function POST(request: Request) {
  const cookieStore = await cookies();
  const accessToken = cookieStore.get("br_access_token")?.value;
  if (!accessToken) {
    return NextResponse.json(
      { ok: false, message: "Not authenticated." },
      { status: 401 },
    );
  }
  const body = (await request.json().catch(() => ({}))) as {
    code?: string;
  };
  const code = body.code?.trim();
  if (!code) {
    return NextResponse.json(
      { ok: false, message: "Verification code required." },
      { status: 400 },
    );
  }
  try {
    const res = await fetch(`https://cognito-idp.${REGION}.amazonaws.com/`, {
      method: "POST",
      headers: {
        "content-type": "application/x-amz-json-1.1",
        "x-amz-target": "AWSCognitoIdentityProviderService.VerifyUserAttribute",
      },
      body: JSON.stringify({
        AccessToken: accessToken,
        AttributeName: "email",
        Code: code,
      }),
    });
    if (!res.ok) {
      return NextResponse.json(
        { ok: false, message: "Invalid or expired verification code." },
        { status: 400 },
      );
    }
    return NextResponse.json(
      { ok: true, message: "Email verified successfully." },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch {
    return NextResponse.json(
      { ok: false, message: "Service unavailable." },
      { status: 503 },
    );
  }
}

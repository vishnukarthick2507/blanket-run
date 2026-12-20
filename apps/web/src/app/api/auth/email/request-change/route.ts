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
    newEmail?: string;
  };
  const newEmail = body.newEmail?.trim().toLowerCase();
  if (!newEmail || !newEmail.includes("@")) {
    return NextResponse.json(
      { ok: false, message: "Valid email required." },
      { status: 400 },
    );
  }
  try {
    const res = await fetch(`https://cognito-idp.${REGION}.amazonaws.com/`, {
      method: "POST",
      headers: {
        "content-type": "application/x-amz-json-1.1",
        "x-amz-target":
          "AWSCognitoIdentityProviderService.UpdateUserAttributes",
      },
      body: JSON.stringify({
        AccessToken: accessToken,
        UserAttributes: [{ Name: "email", Value: newEmail }],
      }),
    });
    if (!res.ok) {
      const text = await res.text();
      return NextResponse.json(
        { ok: false, message: "Email change request failed." },
        { status: res.status === 429 ? 429 : 400 },
      );
    }
    return NextResponse.json(
      { ok: true, message: "Verification code sent to the new email address." },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch {
    return NextResponse.json(
      { ok: false, message: "Service unavailable." },
      { status: 503 },
    );
  }
}

import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { cognitoSignOut } from "@/lib/auth/cognito";

export async function POST() {
  const cookieStore = await cookies();
  const accessToken = cookieStore.get("br_access_token")?.value;
  try {
    await cognitoSignOut(accessToken);
  } catch {
    // Best-effort revocation; always clear cookies.
  }
  const response = NextResponse.json({ ok: true });
  response.cookies.delete("br_access");
  response.cookies.delete("br_access_token");
  response.cookies.delete("br_refresh");
  response.headers.set("Cache-Control", "no-store");
  return response;
}

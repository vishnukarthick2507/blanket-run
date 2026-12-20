import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

const PROTECTED_PREFIXES = [
  "/donor",
  "/centre",
  "/shelter",
  "/volunteer",
  "/admin",
  "/account",
];

const PUBLIC_PATHS = [
  "/",
  "/login",
  "/register",
  "/about",
  "/how-it-works",
  "/contact",
  "/shelter", // landing page
];

export function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;

  // Skip API routes, static files, and Next.js internals
  if (
    pathname.startsWith("/api/") ||
    pathname.startsWith("/_next/") ||
    pathname.startsWith("/favicon") ||
    pathname.includes(".")
  ) {
    return NextResponse.next();
  }

  const isProtected = PROTECTED_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(prefix + "/"),
  );

  if (!isProtected) {
    return NextResponse.next();
  }

  const accessToken = request.cookies.get("br_access")?.value;
  const refreshToken = request.cookies.get("br_refresh")?.value;

  if (!accessToken && !refreshToken) {
    const loginUrl = new URL("/login", request.url);
    loginUrl.searchParams.set("next", pathname);
    return NextResponse.redirect(loginUrl);
  }

  return NextResponse.next();
}

export const config = {
  matcher: [
    "/donor/:path*",
    "/centre/:path*",
    "/shelter/:path*",
    "/volunteer/:path*",
    "/admin/:path*",
    "/account/:path*",
  ],
};

import { NextResponse } from "next/server";
import { cookies } from "next/headers";

const BACKEND_URL = process.env.NEXT_PUBLIC_API_BASE_URL ?? "";

async function proxy(request: Request, pathSegments: string[]) {
  const cookieStore = await cookies();
  // The backend needs the ID token claims (email and custom:role). Access
  // tokens do not carry custom attributes, so the ID token is sent here.
  const idToken = cookieStore.get("br_access")?.value;
  const path = "/" + pathSegments.join("/");
  const url = new URL(path, BACKEND_URL);
  const search = new URL(request.url).search;
  url.search = search;

  const headers = new Headers(request.headers);
  headers.delete("host");
  headers.delete("cookie");
  if (idToken) headers.set("authorization", `Bearer ${idToken}`);

  const body =
    request.method === "GET" || request.method === "HEAD"
      ? null
      : await request.arrayBuffer();
  const init: RequestInit = {
    method: request.method,
    headers,
    body,
  };

  const res = await fetch(url.toString(), init);
  const responseBody = await res.arrayBuffer();
  const response = new NextResponse(responseBody, {
    status: res.status,
    headers: res.headers,
  });
  response.headers.set("Cache-Control", "no-store");
  return response;
}

export async function GET(
  request: Request,
  { params }: { params: Promise<{ path: string[] }> },
) {
  const { path } = await params;
  return proxy(request, path);
}
export async function POST(
  request: Request,
  { params }: { params: Promise<{ path: string[] }> },
) {
  const { path } = await params;
  return proxy(request, path);
}
export async function PUT(
  request: Request,
  { params }: { params: Promise<{ path: string[] }> },
) {
  const { path } = await params;
  return proxy(request, path);
}
export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ path: string[] }> },
) {
  const { path } = await params;
  return proxy(request, path);
}
export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ path: string[] }> },
) {
  const { path } = await params;
  return proxy(request, path);
}

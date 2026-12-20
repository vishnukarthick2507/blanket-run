import type { Role } from "@/lib/types";
import { isKnownRole } from "./cognito";

export interface SessionScopeFields {
  name?: string;
  role?: Role;
  orgId?: string;
  centreId?: string;
  centreName?: string;
  shelterId?: string;
  shelterName?: string;
}

interface MeResponse {
  data?: {
    name?: string;
    role?: string;
    memberships?: Array<{
      orgId: string;
      orgName?: string;
      role: string;
      status: string;
      centreId?: string;
      shelterId?: string;
    }>;
  };
}

/**
 * Fetches /v1/me from the backend API using the verified ID token to enrich
 * the browser session with authoritative membership scope (centreId, shelterId, orgId).
 * Fails gracefully so auth routes never break if /v1/me is temporarily unavailable.
 */
export async function fetchSessionScope(
  idToken: string,
): Promise<SessionScopeFields> {
  const baseUrl = process.env.NEXT_PUBLIC_API_BASE_URL?.trim().replace(
    /\/+$/,
    "",
  );
  if (!baseUrl || !idToken) return {};
  try {
    const res = await fetch(`${baseUrl}/v1/me`, {
      method: "GET",
      headers: {
        Accept: "application/json",
        Authorization: `Bearer ${idToken}`,
      },
      cache: "no-store",
    });
    if (!res.ok) return {};
    const body = (await res.json()) as MeResponse;
    const data = body?.data;
    if (!data) return {};
    const active = (data.memberships ?? []).find((m) => m.status === "ACTIVE");
    const result: SessionScopeFields = {};
    if (typeof data.name === "string" && data.name) {
      result.name = data.name;
    }
    if (active) {
      result.orgId = active.orgId;
      if (isKnownRole(active.role)) {
        result.role = active.role;
      }
      if (active.centreId) {
        result.centreId = active.centreId;
        if (active.orgName) result.centreName = active.orgName;
      }
      if (active.shelterId) {
        result.shelterId = active.shelterId;
        if (active.orgName) result.shelterName = active.orgName;
      }
    } else if (isKnownRole(data.role)) {
      result.role = data.role;
    }
    return result;
  } catch {
    return {};
  }
}

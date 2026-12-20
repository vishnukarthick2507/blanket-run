import type { APIGatewayProxyEventV2 } from "aws-lambda";
import { json, pathParam } from "../lib/http.js";
import { getCtx, getPrincipal } from "./common.js";
import { AdminService } from "../services/admin.js";
import { requirePlatformAdminWithMembership } from "../lib/authorization.js";

export async function adminStatsHandler(event: APIGatewayProxyEventV2) {
  const ctx = getCtx();
  const principal = await getPrincipal(event);
  await requirePlatformAdminWithMembership(principal, ctx.memberships);
  const svc = new AdminService(ctx.audit, ctx.users, ctx.organisations);
  return json(200, await svc.stats(principal));
}

export async function adminListUsersHandler(event: APIGatewayProxyEventV2) {
  const ctx = getCtx();
  const principal = await getPrincipal(event);
  await requirePlatformAdminWithMembership(principal, ctx.memberships);
  const svc = new AdminService(ctx.audit, ctx.users, ctx.organisations);
  return json(200, { items: await svc.listUsers(principal) });
}

export async function adminListAuditHandler(event: APIGatewayProxyEventV2) {
  const ctx = getCtx();
  const principal = await getPrincipal(event);
  await requirePlatformAdminWithMembership(principal, ctx.memberships);
  const svc = new AdminService(ctx.audit, ctx.users, ctx.organisations);
  const entityType = event.queryStringParameters?.entityType;
  const entityId = event.queryStringParameters?.entityId;
  return json(200, {
    items: await svc.listAuditEvents(principal, entityType, entityId),
  });
}

export async function adminListOrgsHandler(event: APIGatewayProxyEventV2) {
  const ctx = getCtx();
  const principal = await getPrincipal(event);
  await requirePlatformAdminWithMembership(principal, ctx.memberships);
  return json(200, { items: await ctx.organisations.listAll() });
}

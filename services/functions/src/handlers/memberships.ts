import type { APIGatewayProxyEventV2 } from "aws-lambda";
import { json, parseJsonBody, pathParam } from "../lib/http.js";
import { getCtx, getPrincipal } from "./common.js";
import { MembershipService } from "../services/memberships.js";

export async function listMembershipsHandler(event: APIGatewayProxyEventV2) {
  const ctx = getCtx();
  const principal = await getPrincipal(event);
  const svc = new MembershipService(
    ctx.memberships,
    ctx.organisations,
    ctx.audit,
  );
  return json(200, {
    items: await svc.list(principal, pathParam(event, "orgId")),
  });
}

export async function assignMembershipHandler(event: APIGatewayProxyEventV2) {
  const ctx = getCtx();
  const principal = await getPrincipal(event);
  const svc = new MembershipService(
    ctx.memberships,
    ctx.organisations,
    ctx.audit,
  );
  return json(
    201,
    await svc.assign(
      principal,
      pathParam(event, "orgId"),
      parseJsonBody(event),
    ),
  );
}

export async function activateMembershipHandler(event: APIGatewayProxyEventV2) {
  const ctx = getCtx();
  const principal = await getPrincipal(event);
  const svc = new MembershipService(
    ctx.memberships,
    ctx.organisations,
    ctx.audit,
  );
  return json(
    200,
    await svc.activate(
      principal,
      pathParam(event, "orgId"),
      pathParam(event, "userId"),
      parseJsonBody(event),
    ),
  );
}

export async function updateMembershipHandler(event: APIGatewayProxyEventV2) {
  const ctx = getCtx();
  const principal = await getPrincipal(event);
  const svc = new MembershipService(
    ctx.memberships,
    ctx.organisations,
    ctx.audit,
  );
  return json(
    200,
    await svc.update(
      principal,
      pathParam(event, "orgId"),
      pathParam(event, "userId"),
      parseJsonBody(event),
    ),
  );
}

export async function revokeMembershipHandler(event: APIGatewayProxyEventV2) {
  const ctx = getCtx();
  const principal = await getPrincipal(event);
  const svc = new MembershipService(
    ctx.memberships,
    ctx.organisations,
    ctx.audit,
  );
  return json(
    200,
    await svc.revoke(
      principal,
      pathParam(event, "orgId"),
      pathParam(event, "userId"),
      parseJsonBody(event),
    ),
  );
}

export async function listMyInvitationsHandler(event: APIGatewayProxyEventV2) {
  const ctx = getCtx();
  const principal = await getPrincipal(event);
  const svc = new MembershipService(
    ctx.memberships,
    ctx.organisations,
    ctx.audit,
  );
  return json(200, { items: await svc.listMyInvitations(principal) });
}

export async function acceptInvitationHandler(event: APIGatewayProxyEventV2) {
  const ctx = getCtx();
  const principal = await getPrincipal(event);
  const svc = new MembershipService(
    ctx.memberships,
    ctx.organisations,
    ctx.audit,
  );
  return json(
    200,
    await svc.acceptInvitation(principal, pathParam(event, "orgId")),
  );
}

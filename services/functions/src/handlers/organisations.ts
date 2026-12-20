import type { APIGatewayProxyEventV2 } from "aws-lambda";
import { json, parseJsonBody, pathParam } from "../lib/http.js";
import { getCtx, getPrincipal } from "./common.js";
import { OrganisationService } from "../services/organisations.js";

export async function createOrganisationHandler(event: APIGatewayProxyEventV2) {
  const ctx = getCtx();
  const principal = await getPrincipal(event);
  const svc = new OrganisationService(
    ctx.organisations,
    ctx.memberships,
    ctx.audit,
  );
  return json(201, await svc.create(principal, parseJsonBody(event)));
}

export async function getOrganisationHandler(event: APIGatewayProxyEventV2) {
  const ctx = getCtx();
  await getPrincipal(event);
  const svc = new OrganisationService(
    ctx.organisations,
    ctx.memberships,
    ctx.audit,
  );
  return json(200, await svc.get(pathParam(event, "orgId")));
}

export async function listOrganisationsHandler(event: APIGatewayProxyEventV2) {
  const ctx = getCtx();
  await getPrincipal(event);
  const svc = new OrganisationService(
    ctx.organisations,
    ctx.memberships,
    ctx.audit,
  );
  const all = await svc.listAll();
  const typeFilter = event.queryStringParameters?.type;
  const statusFilter = event.queryStringParameters?.status;
  const items = all.filter((o) => {
    if (typeFilter && o.type !== typeFilter) return false;
    if (statusFilter && o.approvalStatus !== statusFilter) return false;
    return true;
  });
  return json(200, { items });
}

export async function listPendingOrgsHandler(event: APIGatewayProxyEventV2) {
  const ctx = getCtx();
  const principal = await getPrincipal(event);
  const svc = new OrganisationService(
    ctx.organisations,
    ctx.memberships,
    ctx.audit,
  );
  return json(200, { items: await svc.listPending(principal) });
}

export async function reviewOrganisationHandler(event: APIGatewayProxyEventV2) {
  const ctx = getCtx();
  const principal = await getPrincipal(event);
  const svc = new OrganisationService(
    ctx.organisations,
    ctx.memberships,
    ctx.audit,
  );
  const orgId = pathParam(event, "orgId");
  return json(200, await svc.review(principal, orgId, parseJsonBody(event)));
}

import type { APIGatewayProxyEventV2 } from "aws-lambda";
import { json, parseJsonBody, pathParam } from "../lib/http.js";
import { getCtx, getPrincipal } from "./common.js";
import { RequestService } from "../services/requests.js";
import { NotificationService } from "../services/notifications.js";

function makeRequestService(ctx: ReturnType<typeof getCtx>) {
  const notifications = new NotificationService(
    ctx.notifications,
    ctx.memberships,
    process.env.ALERT_TOPIC_ARN,
    ctx.config.region,
  );
  return new RequestService(
    ctx.requests,
    ctx.authorizer,
    ctx.audit,
    ctx.allocations,
    ctx.tasks,
    ctx.inventory,
    notifications,
    ctx.workflow,
    ctx.outbox,
    ctx.pendingReturns,
  );
}

export async function createRequestHandler(event: APIGatewayProxyEventV2) {
  const ctx = getCtx();
  const principal = await getPrincipal(event);
  const requestedOrgId = event.queryStringParameters?.orgId;
  const svc = makeRequestService(ctx);
  return json(
    201,
    await svc.create(principal, requestedOrgId, parseJsonBody(event)),
  );
}

export async function getRequestHandler(event: APIGatewayProxyEventV2) {
  const ctx = getCtx();
  const principal = await getPrincipal(event);
  const svc = makeRequestService(ctx);
  return json(200, await svc.get(principal, pathParam(event, "requestId")));
}

export async function listRequestsByShelterHandler(
  event: APIGatewayProxyEventV2,
) {
  const ctx = getCtx();
  const principal = await getPrincipal(event);
  const svc = makeRequestService(ctx);
  const orgId = pathParam(event, "orgId");
  return json(200, { items: await svc.listByShelter(principal, orgId) });
}

export async function listRequestsByStatusHandler(
  event: APIGatewayProxyEventV2,
) {
  const ctx = getCtx();
  const principal = await getPrincipal(event);
  const svc = makeRequestService(ctx);
  const status = (event.queryStringParameters?.status ?? "ALL") as any;
  return json(200, { items: await svc.listByStatus(principal, status) });
}

export async function approveRequestHandler(event: APIGatewayProxyEventV2) {
  const ctx = getCtx();
  const principal = await getPrincipal(event);
  const svc = makeRequestService(ctx);
  return json(200, await svc.approve(principal, pathParam(event, "requestId")));
}

export async function rejectRequestHandler(event: APIGatewayProxyEventV2) {
  const ctx = getCtx();
  const principal = await getPrincipal(event);
  const svc = makeRequestService(ctx);
  const body = event.body ? parseJsonBody(event) : undefined;
  return json(
    200,
    await svc.reject(principal, pathParam(event, "requestId"), body),
  );
}

export async function amendRequestHandler(event: APIGatewayProxyEventV2) {
  const ctx = getCtx();
  const principal = await getPrincipal(event);
  const svc = makeRequestService(ctx);
  return json(
    200,
    await svc.amend(
      principal,
      pathParam(event, "requestId"),
      parseJsonBody(event),
    ),
  );
}

export async function resolveAmendmentHandler(event: APIGatewayProxyEventV2) {
  const ctx = getCtx();
  const principal = await getPrincipal(event);
  const svc = makeRequestService(ctx);
  return json(
    200,
    await svc.resolveAmendment(
      principal,
      pathParam(event, "requestId"),
      parseJsonBody(event),
    ),
  );
}

export async function verifyPendingReturnHandler(
  event: APIGatewayProxyEventV2,
) {
  const ctx = getCtx();
  const principal = await getPrincipal(event);
  const svc = makeRequestService(ctx);
  return json(
    200,
    await svc.verifyPendingReturn(
      principal,
      pathParam(event, "requestId"),
      pathParam(event, "returnId"),
      parseJsonBody(event),
    ),
  );
}

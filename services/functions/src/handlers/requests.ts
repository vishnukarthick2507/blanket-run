import type { APIGatewayProxyEventV2 } from "aws-lambda";
import { json, parseJsonBody, pathParam } from "../lib/http.js";
import { getCtx, getPrincipal } from "./common.js";
import { RequestService } from "../services/requests.js";

export async function createRequestHandler(event: APIGatewayProxyEventV2) {
  const ctx = getCtx();
  const principal = await getPrincipal(event);
  // The body schema is strict and has no shelterOrgId. Never trust a body
  // organisation identifier; only an optional query hint may be checked
  // against the caller's active membership.
  const requestedOrgId = event.queryStringParameters?.orgId;
  const svc = new RequestService(ctx.requests, ctx.authorizer);
  return json(
    201,
    await svc.create(principal, requestedOrgId, parseJsonBody(event)),
  );
}

export async function getRequestHandler(event: APIGatewayProxyEventV2) {
  const ctx = getCtx();
  const principal = await getPrincipal(event);
  const svc = new RequestService(ctx.requests, ctx.authorizer);
  return json(200, await svc.get(principal, pathParam(event, "requestId")));
}

export async function listRequestsByShelterHandler(
  event: APIGatewayProxyEventV2,
) {
  const ctx = getCtx();
  const principal = await getPrincipal(event);
  const svc = new RequestService(ctx.requests, ctx.authorizer);
  const orgId = pathParam(event, "orgId");
  return json(200, { items: await svc.listByShelter(principal, orgId) });
}

export async function listRequestsByStatusHandler(
  event: APIGatewayProxyEventV2,
) {
  const ctx = getCtx();
  const principal = await getPrincipal(event);
  const svc = new RequestService(ctx.requests, ctx.authorizer);
  const status = (event.queryStringParameters?.status ?? "SUBMITTED") as any;
  return json(200, { items: await svc.listByStatus(principal, status) });
}

export async function approveRequestHandler(event: APIGatewayProxyEventV2) {
  const ctx = getCtx();
  const principal = await getPrincipal(event);
  const svc = new RequestService(ctx.requests, ctx.authorizer);
  return json(200, await svc.approve(principal, pathParam(event, "requestId")));
}

export async function rejectRequestHandler(event: APIGatewayProxyEventV2) {
  const ctx = getCtx();
  const principal = await getPrincipal(event);
  const svc = new RequestService(ctx.requests, ctx.authorizer);
  return json(200, await svc.reject(principal, pathParam(event, "requestId")));
}

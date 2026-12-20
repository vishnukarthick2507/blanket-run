import type { APIGatewayProxyEventV2 } from "aws-lambda";
import { json, parseJsonBody, pathParam } from "../lib/http.js";
import { getCtx, getPrincipal } from "./common.js";
import { AllocationService } from "../services/allocations.js";

export async function createAllocationHandler(event: APIGatewayProxyEventV2) {
  const ctx = getCtx();
  const principal = await getPrincipal(event);
  const requestId = pathParam(event, "requestId");
  const idempotencyKey =
    event.headers?.["x-idempotency-key"] ??
    event.headers?.["X-Idempotency-Key"] ??
    event.headers?.["idempotency-key"];
  const svc = new AllocationService(
    ctx.allocations,
    ctx.inventory,
    ctx.requests,
    ctx.tasks,
    ctx.audit,
    ctx.authorizer,
    ctx.idempotency,
    ctx.workflow,
  );
  return json(
    201,
    await svc.create(
      principal,
      requestId,
      parseJsonBody(event),
      idempotencyKey,
    ),
  );
}

export async function cancelAllocationHandler(event: APIGatewayProxyEventV2) {
  const ctx = getCtx();
  const principal = await getPrincipal(event);
  const requestId = pathParam(event, "requestId");
  const allocationId = pathParam(event, "allocationId");
  const body = parseJsonBody(event) as any;
  const svc = new AllocationService(
    ctx.allocations,
    ctx.inventory,
    ctx.requests,
    ctx.tasks,
    ctx.audit,
    ctx.authorizer,
    ctx.idempotency,
    ctx.workflow,
  );
  return json(
    200,
    await svc.cancelAllocation(
      principal,
      requestId,
      allocationId,
      body?.reason ?? "Cancelled",
    ),
  );
}

export async function cancelTaskHandler(event: APIGatewayProxyEventV2) {
  const ctx = getCtx();
  const principal = await getPrincipal(event);
  const taskId = pathParam(event, "taskId");
  const body = parseJsonBody(event) as any;
  const svc = new AllocationService(
    ctx.allocations,
    ctx.inventory,
    ctx.requests,
    ctx.tasks,
    ctx.audit,
    ctx.authorizer,
    ctx.idempotency,
    ctx.workflow,
  );
  return json(
    200,
    await svc.cancelTask(principal, taskId, body?.reason ?? "Cancelled"),
  );
}

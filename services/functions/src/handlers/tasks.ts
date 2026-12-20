import type { APIGatewayProxyEventV2 } from "aws-lambda";
import { json, parseJsonBody, pathParam } from "../lib/http.js";
import { getCtx, getPrincipal } from "./common.js";
import { TaskService } from "../services/tasks.js";
import { ValidationError } from "../lib/errors.js";

function taskService(ctx: ReturnType<typeof getCtx>) {
  return new TaskService(
    ctx.tasks,
    ctx.allocations,
    ctx.inventory,
    ctx.requests,
    ctx.audit,
    ctx.authorizer,
    ctx.workflow,
  );
}

export async function listOpenTasksHandler(event: APIGatewayProxyEventV2) {
  const ctx = getCtx();
  const principal = await getPrincipal(event);
  const scope = event.queryStringParameters?.scope ?? "open";
  const svc = taskService(ctx);
  if (scope === "assigned") {
    return json(200, {
      items: await svc.listAssigned(principal, principal.userId),
    });
  }
  if (scope === "awaiting_receipt") {
    return json(200, {
      items: await svc.listAwaitingReceiptForCaller(
        principal,
        event.queryStringParameters?.orgId,
      ),
    });
  }
  if (scope !== "open") {
    throw new ValidationError("Unsupported task scope.");
  }
  return json(200, { items: await svc.listOpen(principal) });
}

export async function listAssignedTasksHandler(event: APIGatewayProxyEventV2) {
  const ctx = getCtx();
  const principal = await getPrincipal(event);
  const userId = pathParam(event, "userId");
  return json(200, {
    items: await taskService(ctx).listAssigned(principal, userId),
  });
}

export async function getTaskHandler(event: APIGatewayProxyEventV2) {
  const ctx = getCtx();
  const principal = await getPrincipal(event);
  return json(
    200,
    await taskService(ctx).get(principal, pathParam(event, "taskId")),
  );
}

export async function claimTaskHandler(event: APIGatewayProxyEventV2) {
  const ctx = getCtx();
  const principal = await getPrincipal(event);
  return json(
    200,
    await taskService(ctx).claim(principal, pathParam(event, "taskId")),
  );
}

export async function updateTaskStatusHandler(event: APIGatewayProxyEventV2) {
  const ctx = getCtx();
  const principal = await getPrincipal(event);
  return json(
    200,
    await taskService(ctx).updateStatus(
      principal,
      pathParam(event, "taskId"),
      parseJsonBody(event),
    ),
  );
}

export async function taskReceiptHandler(event: APIGatewayProxyEventV2) {
  const ctx = getCtx();
  const principal = await getPrincipal(event);
  return json(
    200,
    await taskService(ctx).receipt(
      principal,
      pathParam(event, "taskId"),
      parseJsonBody(event),
    ),
  );
}

export async function returnVerifyHandler(event: APIGatewayProxyEventV2) {
  const ctx = getCtx();
  const principal = await getPrincipal(event);
  return json(
    200,
    await taskService(ctx).returnVerify(
      principal,
      pathParam(event, "taskId"),
      parseJsonBody(event),
    ),
  );
}

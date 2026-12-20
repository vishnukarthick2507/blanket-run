import type { APIGatewayProxyEventV2 } from "aws-lambda";
import { json, parseJsonBody, pathParam } from "../lib/http.js";
import { getCtx, getPrincipal } from "./common.js";
import { InventoryService } from "../services/inventory.js";

export async function getInventoryHandler(event: APIGatewayProxyEventV2) {
  const ctx = getCtx();
  const principal = await getPrincipal(event);
  const svc = new InventoryService(ctx.inventory, ctx.audit, ctx.authorizer);
  return json(200, {
    items: await svc.getCentreInventory(
      principal,
      pathParam(event, "centreId"),
    ),
  });
}

export async function getLedgerHandler(event: APIGatewayProxyEventV2) {
  const ctx = getCtx();
  const principal = await getPrincipal(event);
  const svc = new InventoryService(ctx.inventory, ctx.audit, ctx.authorizer);
  return json(200, {
    items: await svc.getLedger(principal, pathParam(event, "centreId")),
  });
}

export async function adjustInventoryHandler(event: APIGatewayProxyEventV2) {
  const ctx = getCtx();
  const principal = await getPrincipal(event);
  const svc = new InventoryService(ctx.inventory, ctx.audit, ctx.authorizer);
  return json(
    200,
    await svc.adjust(
      principal,
      pathParam(event, "centreId"),
      parseJsonBody(event),
    ),
  );
}

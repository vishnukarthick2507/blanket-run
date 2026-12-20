import type { APIGatewayProxyEventV2 } from "aws-lambda";
import { json, parseJsonBody } from "../lib/http.js";
import { getCtx, getPrincipal } from "./common.js";
import { UserService } from "../services/users.js";

export async function getMeHandler(event: APIGatewayProxyEventV2) {
  const ctx = getCtx();
  const principal = await getPrincipal(event);
  const svc = new UserService(ctx.users, ctx.memberships, ctx.organisations);
  return json(200, await svc.getMe(principal));
}

export async function patchMeHandler(event: APIGatewayProxyEventV2) {
  const ctx = getCtx();
  const principal = await getPrincipal(event);
  const svc = new UserService(ctx.users, ctx.memberships, ctx.organisations);
  return json(200, await svc.updateMe(principal, parseJsonBody(event)));
}

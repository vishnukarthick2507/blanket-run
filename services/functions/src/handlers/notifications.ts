import type { APIGatewayProxyEventV2 } from "aws-lambda";
import { json } from "../lib/http.js";
import { getCtx, getPrincipal } from "./common.js";
import { NotificationService } from "../services/notifications.js";

export async function listNotificationsHandler(event: APIGatewayProxyEventV2) {
  const ctx = getCtx();
  const principal = await getPrincipal(event);
  const svc = new NotificationService(
    ctx.notifications,
    ctx.memberships,
    process.env.ALERT_TOPIC_ARN,
    ctx.config.region,
  );
  const items = await svc.listForPrincipal(principal);
  return json(200, { items });
}

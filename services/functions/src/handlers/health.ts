import type { APIGatewayProxyEventV2 } from "aws-lambda";
import { json } from "../lib/http.js";

/**
 * Lightweight liveness check. It deliberately avoids loading application
 * configuration and does not claim that DynamoDB or any other dependency is
 * healthy.
 */
export async function healthHandler(_event: APIGatewayProxyEventV2) {
  const stage = (process.env.STAGE ?? "dev").trim() || "dev";
  return json(200, {
    status: "ok",
    service: "blanket-run-api",
    stage,
  });
}

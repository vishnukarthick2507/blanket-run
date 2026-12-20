import type { APIGatewayProxyStructuredResultV2 } from "aws-lambda";

import { Router } from "./lib/router.js";
import { getConfig, parseAllowedOrigins } from "./lib/config.js";
import {
  corsHeaders,
  errorResponse,
  getRequestId,
  getRequestOrigin,
} from "./lib/http.js";
import { log } from "./lib/logger.js";

import * as H from "./handlers/health.js";
import * as D from "./handlers/donations.js";
import * as U from "./handlers/users.js";
import * as O from "./handlers/organisations.js";
import * as M from "./handlers/memberships.js";
import * as I from "./handlers/inventory.js";
import * as R from "./handlers/requests.js";
import * as A from "./handlers/allocations.js";
import * as T from "./handlers/tasks.js";
import * as Ad from "./handlers/admin.js";
import * as Up from "./handlers/uploads.js";
import * as N from "./handlers/notifications.js";

function buildRouter(): Router {
  const r = new Router();
  r.add("GET", "/v1/health", H.healthHandler);

  // Users & Invitations
  r.add("GET", "/v1/me", U.getMeHandler);
  r.add("PATCH", "/v1/me", U.patchMeHandler);
  r.add("GET", "/v1/me/invitations", M.listMyInvitationsHandler);
  r.add("POST", "/v1/me/invitations/{orgId}/accept", M.acceptInvitationHandler);
  r.add("GET", "/v1/notifications", N.listNotificationsHandler);

  // Organisations
  r.add("GET", "/v1/organisations", O.listOrganisationsHandler);
  r.add("POST", "/v1/organisations", O.createOrganisationHandler);
  r.add("GET", "/v1/organisations/{orgId}", O.getOrganisationHandler);
  r.add(
    "POST",
    "/v1/admin/organisations/{orgId}/review",
    O.reviewOrganisationHandler,
  );

  // Memberships
  r.add(
    "GET",
    "/v1/admin/organisations/{orgId}/memberships",
    M.listMembershipsHandler,
  );
  r.add(
    "POST",
    "/v1/admin/organisations/{orgId}/memberships",
    M.assignMembershipHandler,
  );
  r.add(
    "POST",
    "/v1/admin/organisations/{orgId}/memberships/{userId}/activate",
    M.activateMembershipHandler,
  );
  r.add(
    "PATCH",
    "/v1/admin/organisations/{orgId}/memberships/{userId}",
    M.updateMembershipHandler,
  );
  r.add(
    "POST",
    "/v1/admin/organisations/{orgId}/memberships/{userId}/revoke",
    M.revokeMembershipHandler,
  );

  // Donations
  r.add("POST", "/v1/donations", D.createDonationHandler);
  r.add("GET", "/v1/donations", D.listDonationsHandler);
  r.add("GET", "/v1/donations/{donationId}", D.getDonationHandler);
  r.add("POST", "/v1/donations/{donationId}/receive", D.receiveDonationHandler);
  r.add("POST", "/v1/donations/{donationId}/verify", D.verifyDonationHandler);
  r.add(
    "POST",
    "/v1/donations/{donationId}/availability",
    D.makeAvailableHandler,
  );
  r.add(
    "GET",
    "/v1/centres/{centreId}/donations",
    D.centreDonationQueueHandler,
  );

  // Inventory
  r.add("GET", "/v1/centres/{centreId}/inventory", I.getInventoryHandler);
  r.add("GET", "/v1/centres/{centreId}/inventory/ledger", I.getLedgerHandler);
  r.add(
    "POST",
    "/v1/centres/{centreId}/inventory/adjustments",
    I.adjustInventoryHandler,
  );

  // Requests
  r.add("POST", "/v1/requests", R.createRequestHandler);
  r.add("GET", "/v1/requests", R.listRequestsByStatusHandler);
  r.add("GET", "/v1/requests/{requestId}", R.getRequestHandler);
  r.add("PATCH", "/v1/requests/{requestId}", R.amendRequestHandler);
  r.add("POST", "/v1/requests/{requestId}/amend", R.amendRequestHandler);
  r.add(
    "POST",
    "/v1/requests/{requestId}/amendments/resolve",
    R.resolveAmendmentHandler,
  );
  r.add(
    "POST",
    "/v1/requests/{requestId}/returns/{returnId}/verify",
    R.verifyPendingReturnHandler,
  );
  r.add("POST", "/v1/requests/{requestId}/approve", R.approveRequestHandler);
  r.add("POST", "/v1/requests/{requestId}/reject", R.rejectRequestHandler);
  r.add("GET", "/v1/shelters/{orgId}/requests", R.listRequestsByShelterHandler);

  // Allocations
  r.add(
    "POST",
    "/v1/requests/{requestId}/allocations",
    A.createAllocationHandler,
  );
  r.add(
    "POST",
    "/v1/requests/{requestId}/allocations/{allocationId}/cancel",
    A.cancelAllocationHandler,
  );

  // Tasks
  r.add("GET", "/v1/tasks", T.listOpenTasksHandler);
  r.add("GET", "/v1/tasks/{taskId}", T.getTaskHandler);
  r.add("POST", "/v1/tasks/{taskId}/claim", T.claimTaskHandler);
  r.add("POST", "/v1/tasks/{taskId}/status", T.updateTaskStatusHandler);
  r.add("POST", "/v1/tasks/{taskId}/receipt", T.taskReceiptHandler);
  r.add(
    "POST",
    "/v1/tasks/{taskId}/return-verification",
    T.returnVerifyHandler,
  );
  r.add("POST", "/v1/tasks/{taskId}/cancel", A.cancelTaskHandler);
  r.add("GET", "/v1/volunteers/{userId}/tasks", T.listAssignedTasksHandler);

  // Admin
  r.add("GET", "/v1/admin/stats", Ad.adminStatsHandler);
  r.add("GET", "/v1/admin/users", Ad.adminListUsersHandler);
  r.add("GET", "/v1/admin/audit-events", Ad.adminListAuditHandler);
  r.add("GET", "/v1/admin/organisations", Ad.adminListOrgsHandler);

  // Uploads and evidence
  r.add("POST", "/v1/uploads/presign", Up.presignUploadHandler);
  r.add("POST", "/v1/uploads/confirm", Up.confirmUploadHandler);
  r.add("GET", "/v1/evidence/{evidenceId}/url", Up.getEvidenceUrlHandler);

  return r;
}

let router: Router | null = null;

function withCors(
  result: APIGatewayProxyStructuredResultV2,
  origin: string | undefined,
  allowedOrigins: string[],
): APIGatewayProxyStructuredResultV2 {
  return {
    ...result,
    headers: {
      ...(result.headers ?? {}),
      ...corsHeaders({ allowedOrigins }, origin),
    },
  };
}

export async function handler(
  event: any,
): Promise<APIGatewayProxyStructuredResultV2> {
  const requestId = getRequestId(event);
  const origin = getRequestOrigin(event);
  const stage = (process.env.STAGE ?? "dev").trim() || "dev";

  // Preflight does not need database configuration.
  if (event.requestContext?.http?.method === "OPTIONS") {
    const allowedOrigins = parseAllowedOrigins(
      process.env.ALLOWED_ORIGINS,
      stage,
    );
    return {
      statusCode: 204,
      headers: corsHeaders({ allowedOrigins }, origin),
      body: "",
    };
  }

  const config = getConfig();
  if (!router) router = buildRouter();
  try {
    const result = await router.dispatch(event);
    if (result) return withCors(result, origin, config.allowedOrigins);
    return withCors(
      {
        statusCode: 404,
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          error: { code: "NOT_FOUND", message: "Route not found.", requestId },
        }),
      },
      origin,
      config.allowedOrigins,
    );
  } catch (err) {
    log("error", "request failed", {
      requestId,
      error: err instanceof Error ? err.message : String(err),
    });
    return errorResponse(err, requestId, config, origin);
  }
}

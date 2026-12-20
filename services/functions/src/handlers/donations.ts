import type { APIGatewayProxyEventV2 } from "aws-lambda";
import { json, parseJsonBody, pathParam } from "../lib/http.js";
import { getCtx, getPrincipal, idempotencyKey } from "./common.js";
import { createDonation } from "../donations.js";
import { DonationService } from "../services/donations.js";
import {
  ForbiddenError,
  NotFoundError,
  ValidationError,
} from "../lib/errors.js";
import {
  isPlatformAdmin,
  hasActivePlatformAdminMembership,
} from "../lib/authorization.js";

function donationService(ctx: ReturnType<typeof getCtx>) {
  return new DonationService({
    donations: ctx.donations,
    inventory: ctx.inventory,
    audit: ctx.audit,
    idempotency: ctx.idempotency,
    authorizer: ctx.authorizer,
  });
}

export async function createDonationHandler(event: APIGatewayProxyEventV2) {
  const ctx = getCtx();
  const principal = await getPrincipal(event);
  const input = parseJsonBody(event) as Record<string, unknown>;
  const preferredCentreId =
    typeof input?.preferredCentreId === "string" &&
    input.preferredCentreId.trim()
      ? input.preferredCentreId.trim()
      : undefined;
  let centreId: string | undefined;
  if (preferredCentreId) {
    const org = await ctx.organisations.get(preferredCentreId);
    if (
      !org ||
      org.approvalStatus !== "APPROVED" ||
      org.type !== "COLLECTION_CENTRE"
    ) {
      throw new ValidationError(
        "The preferred collection centre is not an approved collection centre.",
      );
    }
    centreId = org.orgId;
  } else {
    const approvedCentres = (
      await ctx.organisations.listByStatus("APPROVED")
    ).filter((org) => org.type === "COLLECTION_CENTRE");
    if (approvedCentres.length === 0) {
      throw new ValidationError(
        "No approved collection centre is available yet.",
      );
    }
    centreId = approvedCentres[0]!.orgId;
  }
  const donation = await createDonation(
    input,
    { userId: principal.userId, role: principal.role ?? "" },
    ctx.donations,
    { centreId },
  );
  await ctx.audit.append({
    eventId: crypto.randomUUID(),
    entityType: "DONATION",
    entityId: donation.donationId,
    actorUserId: principal.userId,
    action: "DONATION_SUBMITTED",
    outcome: "SUCCESS",
    createdAt: donation.createdAt,
  });
  return json(201, donation);
}

export async function listDonationsHandler(event: APIGatewayProxyEventV2) {
  const ctx = getCtx();
  const principal = await getPrincipal(event);
  const status = event.queryStringParameters?.status;
  const isAdmin =
    isPlatformAdmin(principal) &&
    (await hasActivePlatformAdminMembership(principal, ctx.memberships));
  if (principal.role === "DONOR" && !isAdmin) {
    const items = await ctx.donations.listByDonor(principal.userId);
    return json(200, { items });
  }
  if (isAdmin) {
    const items = status
      ? await ctx.donations.listByStatus(status)
      : [
          ...(await ctx.donations.listByStatus("PENDING_VERIFICATION")),
          ...(await ctx.donations.listByStatus("RECEIVED")),
          ...(await ctx.donations.listByStatus("VERIFIED")),
        ];
    return json(200, { items });
  }
  if (principal.role === "CENTRE_STAFF") {
    const centreId = event.queryStringParameters?.centreId;
    if (!centreId) {
      throw new ForbiddenError("centreId is required for centre staff.");
    }
    await ctx.authorizer.requireCentreStaff(principal, centreId);
    const items = await ctx.donations.listByCentreStatus(
      centreId,
      status ?? "PENDING_VERIFICATION",
    );
    return json(200, { items });
  }
  throw new ForbiddenError("Your role cannot list donations.");
}

export async function getDonationHandler(event: APIGatewayProxyEventV2) {
  const ctx = getCtx();
  const principal = await getPrincipal(event);
  const id = pathParam(event, "donationId");
  const donation = await ctx.donations.get(id);
  if (!donation) {
    throw new NotFoundError("Donation not found.");
  }
  if (!(
    isPlatformAdmin(principal) &&
    (await hasActivePlatformAdminMembership(principal, ctx.memberships))
  )) {
    if (principal.role === "DONOR") {
      await ctx.authorizer.requireDonorOwner(principal, donation.donorUserId);
    } else if (principal.role === "CENTRE_STAFF") {
      if (!donation.centreId) {
        throw new ForbiddenError("Donation has no assigned centre.");
      }
      await ctx.authorizer.requireCentreStaff(principal, donation.centreId);
    } else {
      throw new ForbiddenError("You are not allowed to view this donation.");
    }
  }
  const events = await ctx.donations.listEvents(id);
  const evidence = await ctx.evidence.listForResource("DONATION", id);
  return json(200, { donation, events, evidence });
}

export async function receiveDonationHandler(event: APIGatewayProxyEventV2) {
  const ctx = getCtx();
  const principal = await getPrincipal(event);
  const id = pathParam(event, "donationId");
  const result = await donationService(ctx).receive(
    principal,
    id,
    parseJsonBody(event),
    idempotencyKey(event),
  );
  return json(200, result);
}

export async function verifyDonationHandler(event: APIGatewayProxyEventV2) {
  const ctx = getCtx();
  const principal = await getPrincipal(event);
  const id = pathParam(event, "donationId");
  const result = await donationService(ctx).verify(
    principal,
    id,
    parseJsonBody(event),
    idempotencyKey(event),
  );
  return json(200, result);
}

export async function makeAvailableHandler(event: APIGatewayProxyEventV2) {
  const ctx = getCtx();
  const principal = await getPrincipal(event);
  const id = pathParam(event, "donationId");
  const result = await donationService(ctx).makeAvailable(
    principal,
    id,
    idempotencyKey(event),
  );
  return json(200, result);
}

export async function centreDonationQueueHandler(
  event: APIGatewayProxyEventV2,
) {
  const ctx = getCtx();
  const principal = await getPrincipal(event);
  const centreId = pathParam(event, "centreId");
  await ctx.authorizer.requireCentreStaff(principal, centreId);
  const status = event.queryStringParameters?.status ?? "PENDING_VERIFICATION";
  const items = await ctx.donations.listByCentreStatus(centreId, status);
  return json(200, { items });
}

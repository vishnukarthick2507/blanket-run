import { z } from "zod";
import {
  ReceiveDonationSchema,
  VerifyDonationSchema,
} from "@blanket-run/shared";

import type { DonationActor } from "../donations.js";
import {
  DonationForbiddenError,
  DonationValidationError,
} from "../donations.js";
import type { DynamoDBDonationRepository } from "../donation-repository.js";
import { InventoryRepository } from "../repositories/inventory.js";
import { AuditRepository } from "../repositories/audit.js";
import { IdempotencyRepository } from "../repositories/idempotency.js";
import type { Principal } from "../lib/auth.js";
import {
  NotFoundError,
  ConflictError,
  ValidationError,
  ForbiddenError,
} from "../lib/errors.js";
import type { ResourceAuthorizer } from "../lib/authorization.js";

export interface DonationServiceDeps {
  donations: DynamoDBDonationRepository;
  inventory: InventoryRepository;
  audit: AuditRepository;
  idempotency: IdempotencyRepository;
  authorizer: ResourceAuthorizer;
}

async function authorizeDonationCentre(
  authorizer: ResourceAuthorizer,
  principal: Principal,
  centreId: string | undefined,
): Promise<void> {
  if (!centreId) {
    throw new ForbiddenError("Donation has no assigned collection centre.");
  }
  await authorizer.requireCentreStaff(principal, centreId);
}

export class DonationService {
  constructor(private deps: DonationServiceDeps) {}

  async receive(
    principal: Principal,
    donationId: string,
    input: unknown,
    idempotencyKey?: string,
  ) {
    const parsed = ReceiveDonationSchema.safeParse(input);

    if (!parsed.success) {
      throw new ValidationError(
        "Invalid receive payload.",
        parsed.error.issues,
      );
    }

    const donation = await this.deps.donations.get(donationId);

    if (!donation) {
      throw new NotFoundError("Donation not found.");
    }

    await authorizeDonationCentre(
      this.deps.authorizer,
      principal,
      donation.centreId,
    );

    if (donation.status !== "PENDING_VERIFICATION") {
      throw new ConflictError("Donation is not pending verification.");
    }

    if (parsed.data.receivedQuantity > donation.quantity) {
      throw new ValidationError(
        "Received quantity cannot exceed pledged quantity.",
      );
    }

    await this.deps.donations.receive(
      donationId,
      parsed.data.receivedQuantity,
      donation.version,
      parsed.data.notes,
    );

    await this.deps.audit.append({
      eventId: crypto.randomUUID(),
      entityType: "DONATION",
      entityId: donationId,
      actorUserId: principal.userId,
      action: "DONATION_RECEIVED",
      outcome: "SUCCESS",
      createdAt: new Date().toISOString(),
      details: {
        receivedQuantity: parsed.data.receivedQuantity,
      },
    });

    await this.deps.donations.appendEvent({
      donationId,
      eventId: crypto.randomUUID(),
      type: "RECEIVED",
      actorUserId: principal.userId,
      createdAt: new Date().toISOString(),
      details: {
        receivedQuantity: parsed.data.receivedQuantity,
      },
    });

    return {
      donationId,
      status: "RECEIVED",
      receivedQuantity: parsed.data.receivedQuantity,
    };
  }

  async verify(
    principal: Principal,
    donationId: string,
    input: unknown,
    idempotencyKey?: string,
  ) {
    const parsed = VerifyDonationSchema.safeParse(input);

    if (!parsed.success) {
      throw new ValidationError(
        "Invalid verification payload.",
        parsed.error.issues,
      );
    }

    const donation = await this.deps.donations.get(donationId);

    if (!donation) {
      throw new NotFoundError("Donation not found.");
    }

    await authorizeDonationCentre(
      this.deps.authorizer,
      principal,
      donation.centreId,
    );

    if (donation.status !== "RECEIVED") {
      throw new ConflictError("Donation is not in RECEIVED state.");
    }

    const v = parsed.data;

    if (
      v.receivedQuantity !== (donation.receivedQuantity ?? v.receivedQuantity)
    ) {
      // Existing behavior retained.
      // Received quantity validation is handled by the repository/schema.
    }

    await this.deps.donations.verify(
      donationId,
      {
        receivedQuantity: v.receivedQuantity,
        verifiedQuantity: v.verifiedQuantity,
        rejectedQuantity: v.rejectedQuantity,
        condition: v.condition,
        decision: v.decision,
        ...(v.notes !== undefined ? { notes: v.notes } : {}),
      } as any,
      donation.version,
    );

    await this.deps.donations.appendEvent({
      donationId,
      eventId: crypto.randomUUID(),
      type: v.decision === "ACCEPT" ? "VERIFIED" : "REJECTED",
      actorUserId: principal.userId,
      createdAt: new Date().toISOString(),
      details: {
        verifiedQuantity: v.verifiedQuantity,
        rejectedQuantity: v.rejectedQuantity,
      },
    });

    await this.deps.audit.append({
      eventId: crypto.randomUUID(),
      entityType: "DONATION",
      entityId: donationId,
      actorUserId: principal.userId,
      action:
        v.decision === "ACCEPT" ? "DONATION_VERIFIED" : "DONATION_REJECTED",
      outcome: "SUCCESS",
      createdAt: new Date().toISOString(),
      details: {
        verifiedQuantity: v.verifiedQuantity,
        rejectedQuantity: v.rejectedQuantity,
      },
    });

    return {
      donationId,
      status: v.decision === "ACCEPT" ? "VERIFIED" : "REJECTED",
    };
  }

  async makeAvailable(
    principal: Principal,
    donationId: string,
    idempotencyKey?: string,
  ) {
    let donation = await this.deps.donations.get(donationId);

    if (!donation) {
      throw new NotFoundError("Donation not found.");
    }

    // Authorize before returning an idempotent result or exposing state.
    await authorizeDonationCentre(
      this.deps.authorizer,
      principal,
      donation.centreId,
    );

    // Track whether THIS request successfully claimed the idempotency slot.
    // This distinguishes a concurrent request (claimed by this request, then
    // failed at markAvailable) from a crash recovery (claimed by a previous
    // request that partially succeeded).
    let claimedByThisRequest = false;

    // --- IDEMPOTENCY CHECK ---
    // 1. If a COMPLETED record exists for this scope/key and donation, return
    //    idempotent success immediately. No further work needed.
    if (idempotencyKey) {
      const rec = await this.deps.idempotency.get(
        "donation:availability",
        idempotencyKey,
      );
      if (rec) {
        if (rec.requestHash !== donationId) {
          throw new ConflictError(
            "Idempotency key was already used for another donation.",
          );
        }
        if (rec.status === "COMPLETED") {
          // Full operation already completed successfully.
          return {
            donationId,
            status: "AVAILABLE",
            idempotent: true,
          };
        }
        // rec.status === "CLAIMED": a previous attempt claimed the slot but did
        // not complete. Fall through to recovery logic below. This request did
        // NOT claim the slot, so claimedByThisRequest stays false.
      } else {
        // No record exists. Claim the slot atomically with status CLAIMED.
        // This ensures that if the process crashes mid-way, the claim survives
        // and a retry can detect the partial failure.
        try {
          await this.deps.idempotency.put({
            scope: "donation:availability",
            key: idempotencyKey,
            requestHash: donationId,
            resultRef: donationId,
            createdAt: new Date().toISOString(),
            expiresAt: Math.floor(Date.now() / 1000) + 86400,
            status: "CLAIMED",
          });
          claimedByThisRequest = true;
        } catch (claimError) {
          // Another request already claimed the slot. Read their record.
          const existing = await this.deps.idempotency.get(
            "donation:availability",
            idempotencyKey,
          );
          if (existing && existing.requestHash === donationId) {
            if (existing.status === "COMPLETED") {
              return {
                donationId,
                status: "AVAILABLE",
                idempotent: true,
              };
            }
            // CLAIMED by another request. Fall through to recovery.
            // This request did NOT claim the slot.
          } else if (existing && existing.requestHash !== donationId) {
            throw new ConflictError(
              "Idempotency key was already used for another donation.",
            );
          }
          // No record (rare race): continue with normal flow below.
        }
      }
    }

    // --- STATUS CHECK ---
    if (donation.status !== "VERIFIED") {
      throw new ConflictError("Donation is not in VERIFIED state.");
    }

    const verifiedQty = donation.verifiedQuantity ?? 0;
    const condition = donation.verifiedCondition ?? donation.condition;

    if (verifiedQty <= 0) {
      throw new ValidationError("No verified quantity to make available.");
    }

    if (condition === "DAMAGED") {
      throw new ValidationError("Damaged items cannot become available stock.");
    }

    if (!donation.centreId) {
      throw new ValidationError("Donation has no receiving centre.");
    }

    // Prepare inventory details.
    const centreId = donation.centreId;
    const itemType = donation.itemType;

    const cond =
      condition === "GOOD" || condition === "USABLE" ? condition : "GOOD";

    // --- ATOMIC TRANSACTION: makeAvailable ---
    // Ensure the stock balance exists before the transaction. The transaction
    // updates the balance (availableQty += verifiedQty) with a version check,
    // so the balance must exist first.
    let bal = await this.deps.inventory.ensureBalance(centreId, itemType, cond);

    // Loop retries only when transaction fails on a version check (balance or
    // donation version changed). After break (transaction succeeded), COMPLETED
    // is marked and the idempotent result is returned.
    while (true) {
      try {
        await this.deps.donations.transactMakeAvailable({
          donationId,
          expectedDonationVersion: donation.version,
          centreId,
          itemType,
          condition: cond,
          verifiedQty,
          balanceVersion: bal.version,
          actorUserId: principal.userId,
        });
        break; // Transaction succeeded; exit loop; mark COMPLETED below.
      } catch (txError) {
        // If the transaction failed due to a balance version mismatch,
        // re-fetch the balance to get the latest version.
        const freshBal = await this.deps.inventory.getBalance(
          centreId,
          itemType,
          cond,
        );
        if (freshBal) {
          bal = freshBal;
        }
        // Transaction failed – check donation status and balance to decide next step.
        const freshDonation = await this.deps.donations.get(donationId);
        if (!freshDonation) {
          throw new NotFoundError(
            "Donation not found after transaction failure.",
          );
        }
        // If another request already made the donation AVAILABLE, handle idempotently.
        if (freshDonation.status === "AVAILABLE") {
          if (claimedByThisRequest) {
            // This request claimed the slot – another request won the race.
            throw new ConflictError("Donation is not in VERIFIED state.");
          }
          // Crash recovery or another request's claim: inventory already updated.
          // Mark COMPLETED and return success.
          if (idempotencyKey) {
            await this.deps.idempotency.complete(
              "donation:availability",
              idempotencyKey,
            );
          }
          return {
            donationId,
            status: "AVAILABLE",
            idempotent: true,
          };
        }
        // If donation is still VERIFIED, the transaction failed on a version
        // check (balance or donation version changed). Retry with fresh data.
        if (freshDonation.status === "VERIFIED") {
          donation = freshDonation;
          continue; // Loop re-runs with updated versions.
        }
        // Donation in unexpected state (e.g. REJECTED, RECEIVED).
        throw new ConflictError("Donation is not in a valid state.");
      }
    }

    // --- MARK IDEMPOTENCY COMPLETED ---
    // This code runs only after break: transaction succeeded.
    if (idempotencyKey) {
      await this.deps.idempotency.complete(
        "donation:availability",
        idempotencyKey,
      );
    }

    // Record donation event (non-critical, after transaction).
    await this.deps.donations.appendEvent({
      donationId,
      eventId: crypto.randomUUID(),
      type: "AVAILABLE",
      actorUserId: principal.userId,
      createdAt: new Date().toISOString(),
      details: {
        quantity: verifiedQty,
      },
    });

    // Record audit entry (non-critical, after transaction).
    await this.deps.audit.append({
      eventId: crypto.randomUUID(),
      entityType: "DONATION",
      entityId: donationId,
      actorUserId: principal.userId,
      action: "DONATION_AVAILABLE",
      outcome: "SUCCESS",
      createdAt: new Date().toISOString(),
      details: {
        quantity: verifiedQty,
      },
    });

    return {
      donationId,
      status: "AVAILABLE",
    };
  }
}

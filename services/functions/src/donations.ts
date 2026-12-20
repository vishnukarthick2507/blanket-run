import { randomUUID } from "node:crypto";
import {
  DonationSubmissionSchema,
  type DonationSubmission,
  type ItemType,
  type DonationCondition,
} from "@blanket-run/shared";

export type DonationStatus =
  | "PENDING_VERIFICATION"
  | "RECEIVED"
  | "VERIFIED"
  | "AVAILABLE"
  | "REJECTED"
  | "CANCELLED";

export interface DonationActor {
  userId: string;
  role: string;
}

export interface Donation {
  donationId: string;
  donorUserId: string;
  itemType: ItemType;
  quantity: number;
  condition: DonationCondition;
  preferredCentreId?: string;
  centreId?: string;
  receivedQuantity?: number;
  verifiedQuantity?: number;
  rejectedQuantity?: number;
  verifiedCondition?: string;
  decision?: "ACCEPT" | "REJECT";
  notes?: string;
  status: DonationStatus;
  version: number;
  createdAt: string;
  updatedAt: string;
}

// Storage contract. A future DynamoDB repository will implement this.
export interface DonationRepository {
  create(donation: Donation): Promise<void>;
}

export class DonationValidationError extends Error {
  constructor(
    public readonly details: Array<{
      field: string;
      message: string;
    }>,
  ) {
    super("The donation request is invalid.");
    this.name = "DonationValidationError";
  }
}

export class DonationForbiddenError extends Error {
  constructor() {
    super("Only authorised donors can create donation pledges.");
    this.name = "DonationForbiddenError";
  }
}

export interface CreateDonationOptions {
  idFactory?: () => string;
  clock?: () => Date;
  // Resolved and validated by the HTTP handler from approved organisation records.
  centreId?: string;
}

export async function createDonation(
  input: unknown,
  actor: DonationActor,
  repository: DonationRepository,
  options: CreateDonationOptions = {},
): Promise<Donation> {
  // Authorisation: only the DONOR role can create a pledge.
  // PLATFORM_ADMIN exceptions require a separate audited workflow.
  if (!actor.userId || actor.role !== "DONOR") {
    throw new DonationForbiddenError();
  }

  // Validate untrusted request data using the shared schema.
  const result = DonationSubmissionSchema.safeParse(input);

  if (!result.success) {
    throw new DonationValidationError(
      result.error.issues.map((issue) => ({
        field: issue.path.join("."),
        message: issue.message,
      })),
    );
  }

  const submission: DonationSubmission = result.data;

  const now = (options.clock ?? (() => new Date()))().toISOString();

  const donation: Donation = {
    donationId: (options.idFactory ?? randomUUID)(),
    donorUserId: actor.userId,
    itemType: submission.itemType,
    quantity: submission.quantity,
    condition: submission.condition,
    ...(submission.preferredCentreId !== undefined
      ? { preferredCentreId: submission.preferredCentreId }
      : {}),
    ...(options.centreId !== undefined ? { centreId: options.centreId } : {}),
    ...(submission.notes !== undefined ? { notes: submission.notes } : {}),
    status: "PENDING_VERIFICATION",
    version: 1,
    createdAt: now,
    updatedAt: now,
  };

  // Persist the pledge. This does not create or modify inventory.
  await repository.create(donation);

  return donation;
}

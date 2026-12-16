import { describe, expect, it, vi } from "vitest";
import {
  createDonation,
  DonationForbiddenError,
  DonationValidationError,
  type Donation,
  type DonationRepository,
} from "../src/donations.js";

const donor = {
  userId: "cognito-user-123",
  role: "DONOR",
};

const validInput = {
  itemType: "BLANKET",
  quantity: 100,
  condition: "NEW",
  preferredCentreId: "centre-demo-001",
  notes: "Clean and packed",
};

function createRepository() {
  const create = vi.fn(async (_donation: Donation): Promise<void> => {});

  const repository: DonationRepository = { create };

  return { repository, create };
}

describe("createDonation", () => {
  it("creates a valid donation pledge", async () => {
    const { repository, create } = createRepository();

    const donation = await createDonation(validInput, donor, repository, {
      idFactory: () => "donation-test-001",
      clock: () => new Date("2026-12-16T10:00:00.000Z"),
    });

    expect(donation).toEqual({
      donationId: "donation-test-001",
      donorUserId: "cognito-user-123",
      itemType: "BLANKET",
      quantity: 100,
      condition: "NEW",
      preferredCentreId: "centre-demo-001",
      notes: "Clean and packed",
      status: "PENDING_VERIFICATION",
      version: 1,
      createdAt: "2026-12-16T10:00:00.000Z",
      updatedAt: "2026-12-16T10:00:00.000Z",
    });

    expect(create).toHaveBeenCalledOnce();
    expect(create).toHaveBeenCalledWith(donation);
  });

  it("rejects a donor identity supplied in the request body", async () => {
    const { repository, create } = createRepository();

    await expect(
      createDonation(
        {
          ...validInput,
          donorUserId: "another-user",
        },
        donor,
        repository,
      ),
    ).rejects.toBeInstanceOf(DonationValidationError);

    expect(create).not.toHaveBeenCalled();
  });

  it("rejects invalid quantities", async () => {
    const { repository, create } = createRepository();

    await expect(
      createDonation({ ...validInput, quantity: -5 }, donor, repository),
    ).rejects.toBeInstanceOf(DonationValidationError);

    expect(create).not.toHaveBeenCalled();
  });

  it("rejects quantities above the maximum", async () => {
    const { repository } = createRepository();

    await expect(
      createDonation({ ...validInput, quantity: 10001 }, donor, repository),
    ).rejects.toBeInstanceOf(DonationValidationError);
  });

  it("rejects unsupported item types", async () => {
    const { repository } = createRepository();

    await expect(
      createDonation({ ...validInput, itemType: "PILLOW" }, donor, repository),
    ).rejects.toBeInstanceOf(DonationValidationError);
  });

  it("rejects users without the DONOR role", async () => {
    const { repository, create } = createRepository();

    await expect(
      createDonation(
        validInput,
        { userId: "staff-123", role: "CENTRE_STAFF" },
        repository,
      ),
    ).rejects.toBeInstanceOf(DonationForbiddenError);

    expect(create).not.toHaveBeenCalled();
  });

  it("does not create inventory when a pledge is submitted", async () => {
    const { repository } = createRepository();

    const donation = await createDonation(validInput, donor, repository);

    expect(donation.status).toBe("PENDING_VERIFICATION");
    expect(donation).not.toHaveProperty("availableQty");
    expect(donation).not.toHaveProperty("inventory");
  });

  it("propagates repository failures", async () => {
    const repository: DonationRepository = {
      create: vi.fn().mockRejectedValue(new Error("Storage unavailable")),
    };

    await expect(createDonation(validInput, donor, repository)).rejects.toThrow(
      "Storage unavailable",
    );
  });
});

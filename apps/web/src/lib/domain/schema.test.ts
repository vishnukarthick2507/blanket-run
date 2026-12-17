import { describe, expect, it } from "vitest";
import {
  AllocationCancellationSchema,
  AllocationCreateSchema,
  MembershipActivationSchema,
  MembershipAssignSchema,
  MembershipRevokeSchema,
  MembershipUpdateSchema,
  OrganisationMemberInviteSchema,
  RegistrationSchema,
  ReturnVerificationSchema,
  TaskCancellationSchema,
  TaskReceiptSchema,
  TaskReturnSchema,
  TaskStatusUpdateSchema,
  VerifyDonationSchema,
} from "@blanket-run/shared";
import * as schemasEntry from "@blanket-run/shared/schemas";

describe("shared package exports", () => {
  it("exposes the same schemas from the root and /schemas entry points", () => {
    expect(schemasEntry.VerifyDonationSchema).toBe(VerifyDonationSchema);
    expect(schemasEntry.TaskReceiptSchema).toBe(TaskReceiptSchema);
    expect(typeof schemasEntry.RegistrationSchema.safeParse).toBe("function");
    expect(typeof schemasEntry.TaskStatusUpdateSchema.safeParse).toBe(
      "function",
    );
    expect(schemasEntry.AllocationCreateSchema).toBe(AllocationCreateSchema);
    expect(schemasEntry.ReturnVerificationSchema).toBe(
      ReturnVerificationSchema,
    );
    expect(schemasEntry.AllocationCancellationSchema).toBe(
      AllocationCancellationSchema,
    );
    expect(schemasEntry.TaskCancellationSchema).toBe(TaskCancellationSchema);
    expect(schemasEntry.MembershipAssignSchema).toBe(MembershipAssignSchema);
    expect(schemasEntry.MembershipActivationSchema).toBe(
      MembershipActivationSchema,
    );
    expect(schemasEntry.MembershipRevokeSchema).toBe(MembershipRevokeSchema);
  });
});

describe("VerifyDonationSchema", () => {
  const base = {
    receivedQuantity: 100,
    verifiedQuantity: 85,
    rejectedQuantity: 15,
    condition: "GOOD" as const,
    decision: "ACCEPT" as const,
  };

  it("accepts a valid partial acceptance", () => {
    expect(VerifyDonationSchema.safeParse(base).success).toBe(true);
  });

  it("accepts full acceptance and full rejection", () => {
    expect(
      VerifyDonationSchema.safeParse({
        ...base,
        verifiedQuantity: 100,
        rejectedQuantity: 0,
      }).success,
    ).toBe(true);
    expect(
      VerifyDonationSchema.safeParse({
        ...base,
        verifiedQuantity: 0,
        rejectedQuantity: 100,
        condition: "DAMAGED",
        decision: "REJECT",
      }).success,
    ).toBe(true);
  });

  it("rejects totals that do not equal receivedQuantity", () => {
    expect(
      VerifyDonationSchema.safeParse({
        ...base,
        verifiedQuantity: 80,
        rejectedQuantity: 15,
      }).success,
    ).toBe(false);
  });

  it("rejects negative or non-integer quantities and zero received", () => {
    expect(
      VerifyDonationSchema.safeParse({ ...base, rejectedQuantity: -1 }).success,
    ).toBe(false);
    expect(
      VerifyDonationSchema.safeParse({
        ...base,
        verifiedQuantity: 84.5,
        rejectedQuantity: 15.5,
      }).success,
    ).toBe(false);
    expect(
      VerifyDonationSchema.safeParse({
        ...base,
        receivedQuantity: 0,
        verifiedQuantity: 0,
        rejectedQuantity: 0,
        decision: "REJECT",
      }).success,
    ).toBe(false);
  });

  it("rejects damaged items accepted as usable stock", () => {
    const result = VerifyDonationSchema.safeParse({
      ...base,
      condition: "DAMAGED",
    });
    expect(result.success).toBe(false);
  });

  it("rejects a zero verified quantity under ACCEPT and non-zero under REJECT", () => {
    expect(
      VerifyDonationSchema.safeParse({
        ...base,
        verifiedQuantity: 0,
        rejectedQuantity: 100,
      }).success,
    ).toBe(false);
    expect(
      VerifyDonationSchema.safeParse({
        ...base,
        decision: "REJECT",
      }).success,
    ).toBe(false);
  });
});

describe("TaskStatusUpdateSchema and TaskReceiptSchema", () => {
  it("allows handover but never volunteer completion", () => {
    expect(
      TaskStatusUpdateSchema.safeParse({
        status: "AWAITING_RECEIPT_CONFIRMATION",
      }).success,
    ).toBe(true);
    expect(
      TaskStatusUpdateSchema.safeParse({ status: "COMPLETED" }).success,
    ).toBe(false);
  });

  it("requires non-negative integers and damaged <= received", () => {
    expect(
      TaskReceiptSchema.safeParse({
        receivedQuantity: 10,
        missingQuantity: 2,
        damagedQuantity: 1,
      }).success,
    ).toBe(true);
    expect(
      TaskReceiptSchema.safeParse({
        receivedQuantity: 10,
        missingQuantity: 2,
        damagedQuantity: 11,
      }).success,
    ).toBe(false);
    expect(
      TaskReceiptSchema.safeParse({
        receivedQuantity: -1,
        missingQuantity: 2,
        damagedQuantity: 0,
      }).success,
    ).toBe(false);
  });
});

describe("AllocationCreateSchema", () => {
  const base = {
    centreId: "centre-demo-chennai",
    itemType: "BLANKET" as const,
    condition: "GOOD" as const,
    quantity: 5,
  };

  it("accepts good and usable stock", () => {
    expect(AllocationCreateSchema.safeParse(base).success).toBe(true);
    expect(
      AllocationCreateSchema.safeParse({ ...base, condition: "USABLE" })
        .success,
    ).toBe(true);
  });

  it("rejects damaged stock and invalid quantities", () => {
    expect(
      AllocationCreateSchema.safeParse({ ...base, condition: "DAMAGED" })
        .success,
    ).toBe(false);
    expect(
      AllocationCreateSchema.safeParse({ ...base, quantity: 0 }).success,
    ).toBe(false);
    expect(
      AllocationCreateSchema.safeParse({ ...base, quantity: 1.5 }).success,
    ).toBe(false);
  });
});

describe("return, cancellation and membership schemas", () => {
  it("validates physical return recording and task cancellation", () => {
    expect(
      TaskReturnSchema.safeParse({ notes: "Returned to centre" }).success,
    ).toBe(true);
    expect(TaskReturnSchema.safeParse({ notes: "No" }).success).toBe(false);
    expect(
      TaskStatusUpdateSchema.safeParse({ status: "RETURNED" }).success,
    ).toBe(false);
    expect(
      TaskStatusUpdateSchema.safeParse({
        status: "RETURNED",
        notes: "Returned to centre",
      }).success,
    ).toBe(true);
    expect(
      TaskCancellationSchema.safeParse({ reason: "Shelter no longer needs it" })
        .success,
    ).toBe(true);
    expect(TaskCancellationSchema.safeParse({ reason: "x" }).success).toBe(
      false,
    );
  });

  it("validates centre return verification invariants", () => {
    const valid = {
      receivedQuantity: 10,
      usableQuantity: 8,
      damagedQuantity: 2,
      missingQuantity: 2,
      notes: "Two damaged and two missing",
    };
    expect(ReturnVerificationSchema.safeParse(valid).success).toBe(true);
    expect(
      ReturnVerificationSchema.safeParse({
        ...valid,
        usableQuantity: 7,
      }).success,
    ).toBe(false);
    expect(
      ReturnVerificationSchema.safeParse({
        ...valid,
        notes: undefined,
      }).success,
    ).toBe(false);
    expect(
      ReturnVerificationSchema.safeParse({
        receivedQuantity: 10,
        usableQuantity: 10,
        damagedQuantity: 0,
        missingQuantity: 0,
      }).success,
    ).toBe(true);
    expect(
      ReturnVerificationSchema.safeParse({ ...valid, usableQuantity: -1 })
        .success,
    ).toBe(false);
  });

  it("requires a reason for allocation cancellation", () => {
    expect(
      AllocationCancellationSchema.safeParse({ reason: "Duplicate request" })
        .success,
    ).toBe(true);
    expect(
      AllocationCancellationSchema.safeParse({ reason: " " }).success,
    ).toBe(false);
  });

  it("enforces membership role scopes and audit reasons", () => {
    expect(
      OrganisationMemberInviteSchema.safeParse({
        email: "staff@example.test",
        role: "CENTRE_STAFF",
      }).success,
    ).toBe(true);
    expect(
      OrganisationMemberInviteSchema.safeParse({
        email: "staff@example.test",
        role: "PLATFORM_ADMIN",
      }).success,
    ).toBe(false);
    expect(
      MembershipAssignSchema.safeParse({
        email: "staff@example.test",
        role: "CENTRE_STAFF",
        centreId: "centre-1",
        reason: "Approved initial staff",
      }).success,
    ).toBe(true);
    expect(
      MembershipAssignSchema.safeParse({
        email: "staff@example.test",
        role: "CENTRE_STAFF",
        reason: "Missing centre",
      }).success,
    ).toBe(false);
    expect(
      MembershipAssignSchema.safeParse({
        email: "staff@example.test",
        role: "SHELTER_STAFF",
        shelterId: "shelter-1",
        centreId: "centre-1",
        reason: "Wrong scope",
      }).success,
    ).toBe(false);
    expect(
      MembershipAssignSchema.safeParse({
        email: "admin@example.test",
        role: "NGO_ADMIN",
        reason: "NGO lead",
      }).success,
    ).toBe(true);
    expect(
      MembershipAssignSchema.safeParse({
        email: "admin@example.test",
        role: "NGO_ADMIN",
        shelterId: "shelter-1",
        reason: "Wrong scope",
      }).success,
    ).toBe(false);
    expect(
      MembershipUpdateSchema.safeParse({
        role: "SHELTER_STAFF",
        shelterId: "shelter-1",
        reason: "Move to shelter team",
      }).success,
    ).toBe(true);
    expect(
      MembershipActivationSchema.safeParse({ reason: "Activate invited staff" })
        .success,
    ).toBe(true);
    expect(
      MembershipRevokeSchema.safeParse({ reason: "Left the organisation" })
        .success,
    ).toBe(true);
    expect(MembershipRevokeSchema.safeParse({ reason: "" }).success).toBe(
      false,
    );
  });
});

describe("RegistrationSchema roles", () => {
  it("never allows PLATFORM_ADMIN through public registration", () => {
    const result = RegistrationSchema.safeParse({
      name: "Test Person",
      email: "person@example.test",
      password: "longpassword",
      role: "PLATFORM_ADMIN",
    });
    expect(result.success).toBe(false);
  });

  it("requires an organisation name for organisation roles", () => {
    expect(
      RegistrationSchema.safeParse({
        name: "Test Person",
        email: "person@example.test",
        password: "longpassword",
        role: "CENTRE_STAFF",
      }).success,
    ).toBe(false);
    expect(
      RegistrationSchema.safeParse({
        name: "Test Person",
        email: "person@example.test",
        password: "longpassword",
        role: "CENTRE_STAFF",
        organisationName: "Demo Centre",
      }).success,
    ).toBe(true);
  });
});

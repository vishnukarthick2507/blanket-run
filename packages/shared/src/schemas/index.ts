import { z } from "zod";

// Supported donation and shelter-request items.
export const ItemTypeSchema = z.enum(["BLANKET", "JACKET"]);

// Condition selected by the donor when creating a pledge.
export const DonationConditionSchema = z.enum(["NEW", "GENTLY_USED"]);

// Final condition assigned by authorised collection-centre staff.
export const VerifiedConditionSchema = z.enum(["GOOD", "USABLE", "DAMAGED"]);

// Donation verification decision. ACCEPT supports both full and partial
// acceptance (verifiedQuantity > 0). REJECT rejects every received item.
export const VerificationDecisionSchema = z.enum(["ACCEPT", "REJECT"]);

// Donor donation pledge request.
export const DonationSubmissionSchema = z
  .object({
    itemType: ItemTypeSchema,
    quantity: z.number().int().positive().max(10000),
    condition: DonationConditionSchema,
    preferredCentreId: z.string().trim().min(1).max(100).optional(),
    notes: z.string().trim().max(500).optional(),
  })
  .strict();

// Shelter request.
export const ShelterRequestSchema = z
  .object({
    itemType: ItemTypeSchema,
    quantity: z.number().int().positive().max(10000),
    urgency: z.enum(["LOW", "NORMAL", "HIGH", "URGENT"]),
    neededBy: z.string().datetime({ offset: true }).optional(),
    deliveryArea: z.string().trim().min(2).max(120).optional(),
    notes: z.string().trim().max(500).optional(),
  })
  .strict();

// Centre staff record physical receipt of a donation.
export const ReceiveDonationSchema = z
  .object({
    receivedQuantity: z.number().int().positive().max(10000),
    notes: z.string().trim().max(500).optional(),
  })
  .strict();

// Centre staff verify a received donation. Accepted (verified) and rejected
// quantities are recorded separately and must add up to the received quantity.
// Example: received 100, verified 85, rejected 15 -> only 85 enter inventory.
export const VerifyDonationSchema = z
  .object({
    receivedQuantity: z.number().int().positive().max(10000),
    verifiedQuantity: z.number().int().nonnegative().max(10000),
    rejectedQuantity: z.number().int().nonnegative().max(10000),
    condition: VerifiedConditionSchema,
    decision: VerificationDecisionSchema,
    notes: z.string().trim().max(500).optional(),
  })
  .strict()
  .superRefine((value, ctx) => {
    if (value.verifiedQuantity > value.receivedQuantity) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["verifiedQuantity"],
        message: "Verified quantity cannot exceed the received quantity.",
      });
    }
    if (value.rejectedQuantity > value.receivedQuantity) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["rejectedQuantity"],
        message: "Rejected quantity cannot exceed the received quantity.",
      });
    }
    if (
      value.verifiedQuantity + value.rejectedQuantity !==
      value.receivedQuantity
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["rejectedQuantity"],
        message:
          "Verified and rejected quantities must add up to the received quantity.",
      });
    }
    if (value.decision === "REJECT" && value.verifiedQuantity !== 0) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["verifiedQuantity"],
        message: "Rejected donations must have a verified quantity of 0.",
      });
    }
    if (value.decision === "ACCEPT" && value.verifiedQuantity < 1) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["verifiedQuantity"],
        message: "Accepted donations need a verified quantity of at least 1.",
      });
    }
    if (value.condition === "DAMAGED" && value.verifiedQuantity > 0) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["condition"],
        message:
          "Damaged items cannot be accepted into usable stock. Reject them or accept only good or usable items.",
      });
    }
  });

// Reserve stock against an approved shelter request. Damaged goods can never
// be allocated as usable stock.
export const AllocationCreateSchema = z
  .object({
    centreId: z.string().trim().min(1).max(100),
    itemType: ItemTypeSchema,
    condition: VerifiedConditionSchema,
    quantity: z.number().int().positive().max(10000),
  })
  .strict()
  .superRefine((value, ctx) => {
    if (value.condition === "DAMAGED") {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["condition"],
        message: "Damaged items cannot be allocated.",
      });
    }
  });

// Physical return recording: the assigned volunteer marks a task RETURNED
// with a short note. Stock stays reserved until centre verification.
export const TaskReturnSchema = z
  .object({
    notes: z
      .string()
      .trim()
      .min(
        3,
        "Add a short note so the centre and shelter understand what happened.",
      )
      .max(500),
  })
  .strict();

// Volunteer advances a claimed delivery task. COMPLETED is deliberately not
// allowed here: only an authorised shelter receipt confirmation can complete a
// delivery.
export const TaskStatusUpdateSchema = z
  .object({
    status: z.enum([
      "PICKED_UP",
      "IN_TRANSIT",
      "AWAITING_RECEIPT_CONFIRMATION",
      "FAILED",
      "RETURNED",
    ]),
    notes: z.string().trim().max(500).optional(),
  })
  .strict()
  .superRefine((value, ctx) => {
    if (value.status === "RETURNED") {
      const parsed = TaskReturnSchema.safeParse({ notes: value.notes });
      if (!parsed.success) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["notes"],
          message:
            parsed.error.issues[0]?.message ??
            "Add a short note so the centre and shelter understand what happened.",
        });
      }
    } else if (
      value.status === "FAILED" &&
      (!value.notes || value.notes.trim().length < 3)
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["notes"],
        message:
          "Add a short note so the centre and shelter understand what happened.",
      });
    }
  });

// Shelter staff confirm receipt of a delivery, including short deliveries.
// receivedQuantity + missingQuantity must equal the expected quantity; this is
// checked against the task in the domain layer and by the backend. Damaged
// goods are recorded separately and never become usable stock.
export const TaskReceiptSchema = z
  .object({
    receivedQuantity: z.number().int().nonnegative().max(10000),
    missingQuantity: z.number().int().nonnegative().max(10000),
    damagedQuantity: z.number().int().nonnegative().max(10000),
    notes: z.string().trim().max(500).optional(),
  })
  .strict()
  .superRefine((value, ctx) => {
    if (value.damagedQuantity > value.receivedQuantity) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["damagedQuantity"],
        message: "Damaged quantity cannot exceed the received quantity.",
      });
    }
  });

// Centre staff verify a return after a task is marked RETURNED. Usable items
// go back to available stock; damaged items stay unusable; missing items need
// an audited write-off note. received + missing must equal the task's expected
// quantity; that check is done against the task in the domain layer/backend.
export const ReturnVerificationSchema = z
  .object({
    receivedQuantity: z.number().int().nonnegative().max(10000),
    usableQuantity: z.number().int().nonnegative().max(10000),
    damagedQuantity: z.number().int().nonnegative().max(10000),
    missingQuantity: z.number().int().nonnegative().max(10000),
    notes: z.string().trim().max(500).optional(),
  })
  .strict()
  .superRefine((value, ctx) => {
    if (
      value.usableQuantity + value.damagedQuantity !==
      value.receivedQuantity
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["damagedQuantity"],
        message:
          "Usable and damaged quantities must add up to the physically returned quantity.",
      });
    }
    if (
      (value.missingQuantity > 0 || value.damagedQuantity > 0) &&
      (!value.notes || value.notes.trim().length < 3)
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["notes"],
        message:
          "Add a short note to record missing or damaged returned goods.",
      });
    }
  });

// Cancel an allocation before pickup. The linked task must still be OPEN or
// CLAIMED. After pickup, use the RETURNED task flow and return verification.
export const AllocationCancellationSchema = z
  .object({
    reason: z.string().trim().min(3).max(500),
  })
  .strict();

// Cancel a task before pickup. The linked allocation releases reserved stock
// exactly once. After pickup, use the RETURNED task flow and centre return
// verification instead.
export const TaskCancellationSchema = z
  .object({
    reason: z.string().trim().min(3).max(500),
  })
  .strict();

// Submit an organisation for approval.
export const OrganisationCreateSchema = z
  .object({
    name: z.string().trim().min(2).max(120),
    type: z.enum(["COLLECTION_CENTRE", "SHELTER", "NGO"]),
    city: z.string().trim().min(2).max(80),
    contactEmail: z.string().trim().email().max(254),
    description: z.string().trim().max(500).optional(),
  })
  .strict();

// Roles that can be held through an organisation membership. PLATFORM_ADMIN
// is deliberately excluded.
export const MembershipRoleSchema = z.enum([
  "NGO_ADMIN",
  "CENTRE_STAFF",
  "SHELTER_STAFF",
]);

// Invite or add a member to an approved organisation.
export const OrganisationMemberInviteSchema = z
  .object({
    email: z.string().trim().email().max(254),
    role: MembershipRoleSchema,
  })
  .strict();

// Platform admin assigns initial authorised organisation staff, or reactivates
// an invited/suspended/revoked membership, with an auditable reason.
export const MembershipAssignSchema = z
  .object({
    email: z.string().trim().email().max(254),
    role: MembershipRoleSchema,
    centreId: z.string().trim().min(1).max(100).optional(),
    shelterId: z.string().trim().min(1).max(100).optional(),
    reason: z.string().trim().min(3).max(500),
  })
  .strict()
  .superRefine((value, ctx) => {
    if (value.role === "CENTRE_STAFF") {
      if (!value.centreId) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["centreId"],
          message: "Centre staff need an assigned centre.",
        });
      }
      if (value.shelterId) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["shelterId"],
          message: "Centre staff must not have a shelter assignment.",
        });
      }
    }
    if (value.role === "SHELTER_STAFF") {
      if (!value.shelterId) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["shelterId"],
          message: "Shelter staff need a shelter assignment.",
        });
      }
      if (value.centreId) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["centreId"],
          message: "Shelter staff must not have a centre assignment.",
        });
      }
    }
    if (value.role === "NGO_ADMIN" && (value.centreId || value.shelterId)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["role"],
        message:
          "NGO admin memberships do not take centre or shelter assignments.",
      });
    }
  });

// Platform admin activates an invited or suspended membership with an audit
// reason. Organisation approval alone never activates a membership.
export const MembershipActivationSchema = z
  .object({
    reason: z.string().trim().min(3).max(500),
  })
  .strict();

// Platform admin changes a membership role or assignment with an audit reason.
export const MembershipUpdateSchema = z
  .object({
    role: MembershipRoleSchema,
    centreId: z.string().trim().min(1).max(100).optional(),
    shelterId: z.string().trim().min(1).max(100).optional(),
    reason: z.string().trim().min(3).max(500),
  })
  .strict()
  .superRefine((value, ctx) => {
    if (value.role === "CENTRE_STAFF") {
      if (!value.centreId) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["centreId"],
          message: "Centre staff need an assigned centre.",
        });
      }
      if (value.shelterId) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["shelterId"],
          message: "Centre staff must not have a shelter assignment.",
        });
      }
    }
    if (value.role === "SHELTER_STAFF") {
      if (!value.shelterId) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["shelterId"],
          message: "Shelter staff need a shelter assignment.",
        });
      }
      if (value.centreId) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["centreId"],
          message: "Shelter staff must not have a centre assignment.",
        });
      }
    }
    if (value.role === "NGO_ADMIN" && (value.centreId || value.shelterId)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["role"],
        message:
          "NGO admin memberships do not take centre or shelter assignments.",
      });
    }
  });

// Platform admin revokes a membership with an audit reason.
export const MembershipRevokeSchema = z
  .object({
    reason: z.string().trim().min(3).max(500),
  })
  .strict();

// Platform admin decision on an organisation.
export const OrganisationReviewSchema = z
  .object({
    decision: z.enum(["APPROVE", "REJECT"]),
    reason: z.string().trim().min(3).max(500),
  })
  .strict();

// Audited inventory adjustment.
export const InventoryAdjustmentSchema = z
  .object({
    itemType: ItemTypeSchema,
    condition: VerifiedConditionSchema,
    quantityDelta: z
      .number()
      .int()
      .min(-10000)
      .max(10000)
      .refine((n) => n !== 0, {
        message: "Adjustment must not be zero.",
      }),
    reason: z.string().trim().min(3).max(300),
  })
  .strict();

// Evidence upload presign request. The server generates the object key and
// validates purpose, MIME type, size, and resource ownership.
export const UploadPurposeSchema = z.enum([
  "DONATION_EVIDENCE",
  "DELIVERY_EVIDENCE",
  "RETURN_EVIDENCE",
]);

export const UploadPresignSchema = z
  .object({
    purpose: UploadPurposeSchema,
    contentType: z.enum([
      "image/jpeg",
      "image/png",
      "image/webp",
      "application/pdf",
    ]),
    sizeBytes: z
      .number()
      .int()
      .positive()
      .max(5 * 1024 * 1024),
    donationId: z.string().trim().min(1).max(100).optional(),
    taskId: z.string().trim().min(1).max(100).optional(),
  })
  .strict()
  .superRefine((value, ctx) => {
    if (value.purpose === "DONATION_EVIDENCE") {
      if (!value.donationId) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["donationId"],
          message: "donationId is required for donation evidence.",
        });
      }
      if (value.taskId) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["taskId"],
          message: "taskId is not allowed for donation evidence.",
        });
      }
    } else {
      if (!value.taskId) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["taskId"],
          message: "taskId is required for task evidence.",
        });
      }
      if (value.donationId) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["donationId"],
          message: "donationId is not allowed for task evidence.",
        });
      }
    }
  });

// Confirm an evidence upload after the browser has uploaded the object to S3.
// The server verifies that the key belongs to the caller and the resource.
export const UploadConfirmSchema = z
  .object({
    purpose: UploadPurposeSchema,
    objectKey: z.string().trim().min(10).max(500),
    contentType: z.enum([
      "image/jpeg",
      "image/png",
      "image/webp",
      "application/pdf",
    ]),
    sizeBytes: z
      .number()
      .int()
      .positive()
      .max(5 * 1024 * 1024),
    donationId: z.string().trim().min(1).max(100).optional(),
    taskId: z.string().trim().min(1).max(100).optional(),
  })
  .strict()
  .superRefine((value, ctx) => {
    if (value.purpose === "DONATION_EVIDENCE") {
      if (!value.donationId) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["donationId"],
          message: "donationId is required for donation evidence.",
        });
      }
      if (value.taskId) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["taskId"],
          message: "taskId is not allowed for donation evidence.",
        });
      }
    } else {
      if (!value.taskId) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["taskId"],
          message: "taskId is required for task evidence.",
        });
      }
      if (value.donationId) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["donationId"],
          message: "donationId is not allowed for task evidence.",
        });
      }
    }
  });

// Account sign-in.
export const LoginSchema = z
  .object({
    email: z.string().trim().email("Enter a valid email address.").max(254),
    password: z
      .string()
      .min(8, "Password must be at least 8 characters.")
      .max(128),
  })
  .strict();

// Public account registration. Roles are never granted automatically.
export const RegistrationSchema = z
  .object({
    name: z.string().trim().min(2, "Enter your full name.").max(120),
    email: z.string().trim().email("Enter a valid email address.").max(254),
    password: z
      .string()
      .min(8, "Password must be at least 8 characters.")
      .max(128),
    role: z.enum([
      "DONOR",
      "VOLUNTEER",
      "NGO_ADMIN",
      "CENTRE_STAFF",
      "SHELTER_STAFF",
    ]),
    organisationName: z.string().trim().max(120).optional(),
    city: z.string().trim().max(80).optional(),
  })
  .strict()
  .superRefine((value, ctx) => {
    const needsOrganisation = [
      "NGO_ADMIN",
      "CENTRE_STAFF",
      "SHELTER_STAFF",
    ].includes(value.role);
    if (
      needsOrganisation &&
      (!value.organisationName || value.organisationName.length < 2)
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["organisationName"],
        message: "Enter the name of your organisation.",
      });
    }
  });

// Public contact form.
export const ContactMessageSchema = z
  .object({
    name: z.string().trim().min(2, "Enter your name.").max(120),
    email: z.string().trim().email("Enter a valid email address.").max(254),
    subject: z.string().trim().min(3, "Enter a short subject.").max(120),
    message: z.string().trim().min(10, "Tell us a little more.").max(2000),
  })
  .strict();

// TypeScript types inferred from Zod schemas.
export type ItemType = z.infer<typeof ItemTypeSchema>;

export type DonationCondition = z.infer<typeof DonationConditionSchema>;

export type VerifiedCondition = z.infer<typeof VerifiedConditionSchema>;

export type VerificationDecision = z.infer<typeof VerificationDecisionSchema>;

export type DonationSubmission = z.infer<typeof DonationSubmissionSchema>;

export type ShelterRequest = z.infer<typeof ShelterRequestSchema>;

export type ReceiveDonationInput = z.infer<typeof ReceiveDonationSchema>;

export type VerifyDonationInput = z.infer<typeof VerifyDonationSchema>;

export type AllocationCreateInput = z.infer<typeof AllocationCreateSchema>;

export type TaskStatusUpdateInput = z.infer<typeof TaskStatusUpdateSchema>;
export type TaskReturnInput = z.infer<typeof TaskReturnSchema>;
export type TaskReceiptInput = z.infer<typeof TaskReceiptSchema>;
export type ReturnVerificationInput = z.infer<typeof ReturnVerificationSchema>;
export type AllocationCancellationInput = z.infer<
  typeof AllocationCancellationSchema
>;
export type TaskCancellationInput = z.infer<typeof TaskCancellationSchema>;
export type MembershipRole = z.infer<typeof MembershipRoleSchema>;
export type OrganisationCreateInput = z.infer<typeof OrganisationCreateSchema>;

export type OrganisationMemberInviteInput = z.infer<
  typeof OrganisationMemberInviteSchema
>;

export type MembershipAssignInput = z.infer<typeof MembershipAssignSchema>;
export type MembershipActivationInput = z.infer<
  typeof MembershipActivationSchema
>;
export type MembershipUpdateInput = z.infer<typeof MembershipUpdateSchema>;
export type MembershipRevokeInput = z.infer<typeof MembershipRevokeSchema>;
export type OrganisationReviewInput = z.infer<typeof OrganisationReviewSchema>;
export type InventoryAdjustmentInput = z.infer<
  typeof InventoryAdjustmentSchema
>;
export type UploadPurpose = z.infer<typeof UploadPurposeSchema>;
export type UploadPresignInput = z.infer<typeof UploadPresignSchema>;
export type UploadConfirmInput = z.infer<typeof UploadConfirmSchema>;

export type LoginInput = z.infer<typeof LoginSchema>;

export type RegistrationInput = z.infer<typeof RegistrationSchema>;

export type ContactMessageInput = z.infer<typeof ContactMessageSchema>;

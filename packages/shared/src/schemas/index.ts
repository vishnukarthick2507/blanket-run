import { z } from "zod";

// Supported donation and shelter-request items.
export const ItemTypeSchema = z.enum(["BLANKET", "JACKET"]);

// Condition selected by the donor when creating a pledge.
export const DonationConditionSchema = z.enum(["NEW", "GENTLY_USED"]);

// Final condition assigned by authorised collection-centre staff.
export const VerifiedConditionSchema = z.enum(["GOOD", "USABLE", "DAMAGED"]);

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
    notes: z.string().trim().max(500).optional(),
  })
  .strict();

// TypeScript types inferred from Zod schemas.
export type ItemType = z.infer<typeof ItemTypeSchema>;

export type DonationCondition = z.infer<typeof DonationConditionSchema>;

export type VerifiedCondition = z.infer<typeof VerifiedConditionSchema>;

export type DonationSubmission = z.infer<typeof DonationSubmissionSchema>;

export type ShelterRequest = z.infer<typeof ShelterRequestSchema>;

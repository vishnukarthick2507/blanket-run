import { z } from "zod";

export const ItemTypeSchema = z.enum(["BLANKET", "JACKET"]);

export const ItemConditionSchema = z.enum(["NEW", "GENTLY_USED"]);

export const DonationSubmissionSchema = z.object({
  itemType: ItemTypeSchema,
  quantity: z.number().int().positive(),
  condition: ItemConditionSchema,
  notes: z.string().trim().max(500).optional(),
});

export const ShelterRequestSchema = z.object({
  itemType: ItemTypeSchema,
  quantity: z.number().int().positive(),
  urgency: z.enum(["LOW", "NORMAL", "HIGH", "URGENT"]),
  notes: z.string().trim().max(500).optional(),
});

export type ItemType = z.infer<typeof ItemTypeSchema>;
export type ItemCondition = z.infer<typeof ItemConditionSchema>;
export type DonationSubmission = z.infer<typeof DonationSubmissionSchema>;
export type ShelterRequest = z.infer<typeof ShelterRequestSchema>;

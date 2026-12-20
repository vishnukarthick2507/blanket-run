import { InventoryAdjustmentSchema } from "@blanket-run/shared";
import { InventoryRepository } from "../repositories/inventory.js";
import { AuditRepository } from "../repositories/audit.js";
import { ValidationError } from "../lib/errors.js";
import type { Principal } from "../lib/auth.js";
import { ResourceAuthorizer } from "../lib/authorization.js";
import { randomUUID } from "node:crypto";

export class InventoryService {
  constructor(
    private inventory: InventoryRepository,
    private audit: AuditRepository,
    private authorizer: ResourceAuthorizer,
  ) {}

  async getCentreInventory(principal: Principal, centreId: string) {
    await this.authorizer.requireCentreStaff(principal, centreId);
    return this.inventory.listBalances(centreId);
  }

  async getLedger(principal: Principal, centreId: string) {
    await this.authorizer.requireCentreStaff(principal, centreId);
    return this.inventory.listLedger(centreId);
  }

  async adjust(principal: Principal, centreId: string, input: unknown) {
    await this.authorizer.requireCentreStaff(principal, centreId);
    const parsed = InventoryAdjustmentSchema.safeParse(input);
    if (!parsed.success)
      throw new ValidationError(
        "Invalid adjustment payload.",
        parsed.error.issues,
      );
    const { itemType, condition, quantityDelta, reason } = parsed.data;
    const bal = await this.inventory.getBalance(centreId, itemType, condition);
    if (!bal) {
      await this.inventory.ensureBalance(centreId, itemType, condition);
    }
    const b = (await this.inventory.getBalance(centreId, itemType, condition))!;
    if (b.availableQty + quantityDelta < 0)
      throw new ValidationError("Adjustment would make stock negative.");
    await this.inventory.adjustAvailable(
      centreId,
      itemType,
      condition,
      quantityDelta,
      b.version,
    );
    await this.inventory.appendLedger({
      centreId,
      itemType,
      condition,
      entryId: randomUUID(),
      type: "ADJUSTMENT",
      quantityDelta,
      reference: "manual",
      note: reason,
      actorUserId: principal.userId,
      createdAt: new Date().toISOString(),
    });
    await this.audit.append({
      eventId: randomUUID(),
      entityType: "INVENTORY",
      entityId: `${centreId}:${itemType}:${condition}`,
      actorUserId: principal.userId,
      action: "INVENTORY_ADJUSTED",
      outcome: "SUCCESS",
      createdAt: new Date().toISOString(),
      details: { quantityDelta, reason },
    });
    return { centreId, itemType, condition, quantityDelta };
  }
}

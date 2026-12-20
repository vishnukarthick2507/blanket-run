// Shared DynamoDB transaction helpers. All multi-record state changes in the
// amendment, allocation, receipt and return workflows go through these helpers
// so related records change together or not at all.

import { TransactWriteCommand } from "@aws-sdk/lib-dynamodb";
import type { DynamoDBDocumentClient } from "@aws-sdk/lib-dynamodb";
import { ConflictError } from "../lib/errors.js";

export type TransactItem = Record<string, any>;

export class RetryableTransactionConflict extends Error {
  constructor(message = "Transaction conflict, retry is safe.") {
    super(message);
    this.name = "RetryableTransactionConflict";
  }
}

function cancellationReasons(err: any): Array<{ Code?: string }> {
  const raw = err?.CancellationReasons;
  if (Array.isArray(raw)) return raw;
  if (
    err?.cause?.CancellationReasons &&
    Array.isArray(err.cause.CancellationReasons)
  )
    return err.cause.CancellationReasons;
  return [];
}

export function isConditionalCheckFailed(err: any): boolean {
  return (
    err?.name === "ConditionalCheckFailedException" ||
    err?.Code === "ConditionalCheckFailedException"
  );
}

export function isTransactionCanceled(err: any): boolean {
  return (
    err?.name === "TransactionCanceledException" ||
    err?.Code === "TransactionCanceledException" ||
    err?.__type?.includes("TransactionCanceledException") === true
  );
}

/** True only when a transaction failed because another writer changed a
 * conditionally checked item at the same time. Safe to retry after re-reading. */
export function isTransactionConflict(err: any): boolean {
  if (err instanceof RetryableTransactionConflict) return true;
  if (!isTransactionCanceled(err)) return false;
  const reasons = cancellationReasons(err);
  return (
    reasons.length > 0 &&
    reasons.some((r) => r.Code === "TransactionConflict") &&
    reasons.every(
      (r) => r.Code === "TransactionConflict" || !r.Code || r.Code === "None",
    )
  );
}

function mapTransactionError(err: any, message?: string): Error {
  if (isTransactionCanceled(err)) {
    const reasons = cancellationReasons(err);
    if (reasons.some((r) => r.Code === "ConditionalCheckFailed")) {
      return new ConflictError(
        message ?? "The operation conflicts with the current state.",
      );
    }
    if (reasons.some((r) => r.Code === "TransactionConflict")) {
      return new RetryableTransactionConflict();
    }
    return new ConflictError(
      message ?? "The transaction could not be completed safely.",
    );
  }
  return err;
}

export class WorkflowRepository {
  constructor(
    private readonly client: DynamoDBDocumentClient,
    private readonly tableName: string,
  ) {}

  get table(): string {
    return this.tableName;
  }

  async transact(
    items: TransactItem[],
    conflictMessage?: string,
  ): Promise<void> {
    if (items.length === 0) return;
    try {
      await this.client.send(
        new TransactWriteCommand({ TransactItems: items }),
      );
    } catch (err) {
      const mapped = mapTransactionError(err, conflictMessage);
      if (mapped instanceof RetryableTransactionConflict) {
        throw new ConflictError(
          conflictMessage ??
            "The transaction conflicted with another update. Retry safely.",
        );
      }
      throw mapped;
    }
  }

  /** Bounded retries for pure transaction conflicts only. Conditional check
   * failures and unrelated errors are never retried and surface as 409/500. */
  async transactWithRetry(
    makeItems: () => Promise<TransactItem[]>,
    maxAttempts = 3,
    conflictMessage?: string,
  ): Promise<void> {
    let lastError: unknown;
    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      try {
        const items = await makeItems();
        if (items.length === 0) return;
        await this.client.send(
          new TransactWriteCommand({ TransactItems: items }),
        );
        return;
      } catch (err) {
        lastError = err;
        if (isTransactionConflict(err) && attempt < maxAttempts) {
          continue;
        }
        throw mapTransactionError(err, conflictMessage);
      }
    }
    throw mapTransactionError(lastError, conflictMessage);
  }
}

const nowIso = () => new Date().toISOString();

export function putItem(
  table: string,
  item: Record<string, any>,
  condition?: string,
): TransactItem {
  return {
    Put: {
      TableName: table,
      Item: item,
      ...(condition ? { ConditionExpression: condition } : {}),
    },
  };
}

export function balanceUpdateItem(
  table: string,
  centreId: string,
  itemType: string,
  condition: string,
  deltas: { available?: number; reserved?: number; delivered?: number },
  expectedVersion: number,
): TransactItem {
  const available = deltas.available ?? 0;
  const reserved = deltas.reserved ?? 0;
  const delivered = deltas.delivered ?? 0;
  const sets = [
    "availableQty = availableQty + :ad",
    "reservedQty = reservedQty + :rd",
    "updatedAt = :u",
    "version = :nv",
  ];
  const values: Record<string, unknown> = {
    ":ad": available,
    ":rd": reserved,
    ":u": nowIso(),
    ":v": expectedVersion,
    ":nv": expectedVersion + 1,
    ":minAvail": available < 0 ? -available : 0,
    ":minRes": reserved < 0 ? -reserved : 0,
  };
  if (delivered !== 0) {
    sets.push("deliveredQty = deliveredQty + :dd");
    values[":dd"] = delivered;
  }
  return {
    Update: {
      TableName: table,
      Key: {
        PK: `CENTRE#${centreId}`,
        SK: `STOCK#${itemType}#${condition}`,
      },
      UpdateExpression: `SET ${sets.join(", ")}`,
      ConditionExpression:
        "version = :v AND availableQty >= :minAvail AND reservedQty >= :minRes",
      ExpressionAttributeValues: values,
    },
  };
}

export function ledgerPutItem(
  table: string,
  entry: {
    centreId: string;
    itemType: string;
    condition: string;
    entryId: string;
    type:
      | "RECEIPT"
      | "RESERVATION"
      | "RELEASE"
      | "DELIVERY"
      | "ADJUSTMENT"
      | "RETURN"
      | "WRITE_OFF";
    quantityDelta: number;
    reference: string;
    note?: string;
    actorUserId: string;
    createdAt: string;
    sortKeySuffix?: string;
  },
  deterministic = true,
): TransactItem {
  const suffix = entry.sortKeySuffix ?? `${entry.createdAt}#${entry.entryId}`;
  const { sortKeySuffix: _ignored, ...fields } = entry;
  return {
    Put: {
      TableName: table,
      Item: {
        PK: `STOCK#${entry.centreId}#${entry.itemType}#${entry.condition}`,
        SK: `ENTRY#${suffix}`,
        entityType: "STOCK_LEDGER",
        GSI3PK: `CENTRE#${entry.centreId}#LEDGER`,
        GSI3SK: `${entry.createdAt}#${entry.entryId}`,
        ...fields,
      },
      ...(deterministic
        ? {
            ConditionExpression:
              "attribute_not_exists(PK) AND attribute_not_exists(SK)",
          }
        : {}),
    },
  };
}

export function auditPutItem(
  table: string,
  event: Record<string, any>,
): TransactItem {
  return putItem(table, {
    PK: `AUDIT#${event.entityType}#${event.entityId}`,
    SK: `EVENT#${event.createdAt}#${event.eventId}`,
    GSI3PK: "AUDIT#ALL",
    GSI3SK: `${event.createdAt}#${event.eventId}`,
    ...event,
  });
}

export function taskEventPutItem(
  table: string,
  taskId: string,
  type: string,
  actorUserId: string,
  createdAt: string,
  eventId: string,
  details?: Record<string, unknown>,
): TransactItem {
  return putItem(table, {
    PK: `TASK#${taskId}`,
    SK: `EVENT#${createdAt}#${eventId}`,
    entityType: "TASK_EVENT",
    taskId,
    type,
    actorUserId,
    createdAt,
    ...(details ? { details } : {}),
  });
}

export function allocationUpdateItem(
  table: string,
  requestId: string,
  allocationId: string,
  updates: { status?: string; quantity?: number },
  expectedVersion: number,
  conditionExtra?: string,
): TransactItem {
  const sets = ["updatedAt = :u", "version = :nv"];
  const names: Record<string, string> = {};
  const values: Record<string, any> = {
    ":u": nowIso(),
    ":v": expectedVersion,
    ":nv": expectedVersion + 1,
  };
  if (updates.status !== undefined) {
    sets.push("#s = :s");
    names["#s"] = "status";
    values[":s"] = updates.status;
  }
  if (updates.quantity !== undefined) {
    sets.push("quantity = :q");
    values[":q"] = updates.quantity;
  }
  return {
    Update: {
      TableName: table,
      Key: { PK: `REQUEST#${requestId}`, SK: `ALLOCATION#${allocationId}` },
      UpdateExpression: `SET ${sets.join(", ")}`,
      ConditionExpression: conditionExtra
        ? `version = :v AND ${conditionExtra}`
        : "version = :v",
      ...(Object.keys(names).length ? { ExpressionAttributeNames: names } : {}),
      ExpressionAttributeValues: values,
    },
  };
}

export function taskUpdateItem(
  table: string,
  taskId: string,
  updates: {
    status?: string;
    expectedQuantity?: number;
    notes?: string | null;
    [key: string]: unknown;
  },
  expectedVersion: number,
  conditionExtra?: string,
  gsiUpdate = true,
): TransactItem {
  const sets = ["updatedAt = :u", "version = :nv"];
  const names: Record<string, string> = {};
  const values: Record<string, any> = {
    ":u": nowIso(),
    ":v": expectedVersion,
    ":nv": expectedVersion + 1,
  };
  for (const [key, value] of Object.entries(updates)) {
    if (value === undefined) continue;
    if (key === "status") {
      sets.push("#status = :status");
      names["#status"] = "status";
      values[":status"] = value;
      if (gsiUpdate) {
        sets.push("GSI1PK = :gpk");
        values[":gpk"] = `TASK#STATUS#${value}`;
      }
    } else {
      sets.push(`#f_${key} = :f_${key}`);
      names[`#f_${key}`] = key;
      values[`:f_${key}`] = value;
    }
  }
  return {
    Update: {
      TableName: table,
      Key: { PK: `TASK#${taskId}`, SK: "META" },
      UpdateExpression: `SET ${sets.join(", ")}`,
      ConditionExpression: conditionExtra
        ? `version = :v AND ${conditionExtra}`
        : "version = :v",
      ...(Object.keys(names).length ? { ExpressionAttributeNames: names } : {}),
      ExpressionAttributeValues: values,
    },
  };
}

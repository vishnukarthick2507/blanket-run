import { createDocumentClient } from "../repositories/dynamodb-client.js";
import { getConfig } from "../lib/config.js";
import { ResourceAuthorizer } from "../lib/authorization.js";
import { DynamoDBDonationRepository } from "../donation-repository.js";
import { InventoryRepository } from "../repositories/inventory.js";
import { AuditRepository } from "../repositories/audit.js";
import { IdempotencyRepository } from "../repositories/idempotency.js";
import { UserRepository } from "../repositories/users.js";
import { OrganisationRepository } from "../repositories/organisations.js";
import { MembershipRepository } from "../repositories/memberships.js";
import { RequestRepository } from "../repositories/requests.js";
import { AllocationRepository } from "../repositories/allocations.js";
import { TaskRepository } from "../repositories/tasks.js";
import { EvidenceRepository } from "../repositories/evidence.js";
import { NotificationRepository } from "../repositories/notifications.js";
import { WorkflowRepository } from "../repositories/workflows.js";
import { PendingReturnRepository } from "../repositories/pending-returns.js";
import { OutboxRepository } from "../repositories/outbox.js";

export function buildContext() {
  const config = getConfig();
  const client = createDocumentClient(config.region);
  const memberships = new MembershipRepository(client, config.tableName);
  return {
    config,
    client,
    authorizer: new ResourceAuthorizer(memberships),
    donations: new DynamoDBDonationRepository(client, config.tableName),
    inventory: new InventoryRepository(client, config.tableName),
    audit: new AuditRepository(client, config.tableName),
    idempotency: new IdempotencyRepository(client, config.tableName),
    users: new UserRepository(client, config.tableName),
    organisations: new OrganisationRepository(client, config.tableName),
    memberships,
    requests: new RequestRepository(client, config.tableName),
    allocations: new AllocationRepository(client, config.tableName),
    tasks: new TaskRepository(client, config.tableName),
    evidence: new EvidenceRepository(client, config.tableName),
    notifications: new NotificationRepository(client, config.tableName),
    workflow: new WorkflowRepository(client, config.tableName),
    pendingReturns: new PendingReturnRepository(client, config.tableName),
    outbox: new OutboxRepository(client, config.tableName),
  };
}

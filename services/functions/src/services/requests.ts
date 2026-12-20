import type { DynamoDBDocumentClient } from "@aws-sdk/lib-dynamodb";
import type { Principal } from "../lib/auth.js";
import { ResourceAuthorizer } from "../lib/authorization.js";
import { randomUUID } from "node:crypto";

export type RequestStatus =
  | "SUBMITTED"
  | "APPROVED"
  | "REJECTED"
  | "FULLY_ALLOCATED"
  | "PARTIALLY_ALLOCATED";

export interface Request {
  requestId: string;
  userId: string;
  role: string;
  orgId?: string;
  centreId?: string;
  shelterId?: string;
  itemType?: string;
  expectedQuantity: number;
  allocatedQuantity: number;
  fulfilledQuantity: number;
  status: RequestStatus;
  createdAt: string;
  version: number;
}

export interface RequestRepository {
  get(requestId: string): Promise<Request | null>;
  updateStatus(
    requestId: string,
    status: RequestStatus,
    allocatedQuantity: number,
    fulfilledQuantity: number,
    version: number,
  ): Promise<void>;
  getByUser(userId: string): Promise<Request[]>;
}

export class RequestService {
  constructor(
    private requests: any,
    private authorizer: any,
  ) {}

  async create(
    principal: Principal,
    orgId: string | undefined,
    input: any,
  ): Promise<Request> {
    const req: Request = {
      requestId: randomUUID(),
      userId: principal.userId,
      role: principal.role ?? "unknown",
      expectedQuantity: input?.expectedQuantity ?? 1,
      allocatedQuantity: 0,
      fulfilledQuantity: 0,
      status: "SUBMITTED",
      createdAt: new Date().toISOString(),
      version: 1,
    };
    if (orgId) req.orgId = orgId as string;
    return req;
  }

  async get(principal: Principal, requestId: string): Promise<Request | null> {
    return null;
  }

  async listByShelter(principal: Principal, orgId: string): Promise<Request[]> {
    return [];
  }

  async listByStatus(principal: Principal, status?: any): Promise<Request[]> {
    return [];
  }

  async approve(principal: Principal, requestId: string): Promise<void> {
    // Approve logic - requires platform admin with active membership
  }

  async reject(principal: Principal, requestId: string): Promise<void> {
    // Reject logic
  }
}

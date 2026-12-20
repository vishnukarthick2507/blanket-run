import { randomUUID } from "node:crypto";
import { UploadConfirmSchema, UploadPresignSchema } from "@blanket-run/shared";
import type { Principal } from "../lib/auth.js";
import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
  ValidationError,
} from "../lib/errors.js";
import { ResourceAuthorizer, isPlatformAdmin } from "../lib/authorization.js";
import type { DynamoDBDonationRepository } from "../donation-repository.js";
import type { TaskRepository } from "../repositories/tasks.js";
import {
  EvidenceRepository,
  type EvidencePurpose,
  type EvidenceRecord,
} from "../repositories/evidence.js";
import {
  presignS3Get,
  presignS3Head,
  presignS3Put,
} from "../lib/s3-presign.js";

export interface UploadServiceDeps {
  authorizer: ResourceAuthorizer;
  donations: Pick<DynamoDBDonationRepository, "get">;
  tasks: Pick<TaskRepository, "get">;
  evidence: EvidenceRepository;
  bucketName: string;
  region: string;
  presigner?: (input: {
    bucket: string;
    key: string;
    region: string;
    contentType: string;
    contentLength: number;
    expiresInSeconds: number;
  }) => string | Promise<string>;
  readSigner?: (input: {
    method: "GET" | "HEAD";
    bucket: string;
    key: string;
    region: string;
    expiresInSeconds: number;
  }) => string;
  headObject?: (input: {
    bucket: string;
    key: string;
    region: string;
  }) => Promise<{ contentLength: number; contentType: string }>;
  idFactory?: () => string;
  now?: () => Date;
}

const EXTENSIONS: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "application/pdf": "pdf",
};

const EXPIRY_SECONDS = 300;
const EVIDENCE_FILENAME = /^[A-Za-z0-9-]{8,64}\.(jpg|png|webp|pdf)$/;

interface PurposeInput {
  purpose: EvidencePurpose;
  donationId?: string | undefined;
  taskId?: string | undefined;
}

export class UploadService {
  constructor(private readonly deps: UploadServiceDeps) {}

  async presign(principal: Principal, input: unknown) {
    const parsed = UploadPresignSchema.safeParse(input);
    if (!parsed.success) {
      throw new ValidationError("Invalid upload payload.", parsed.error.issues);
    }
    const data = parsed.data;

    await this.authorizePurpose(principal, data);

    if (!this.deps.bucketName) {
      throw new Error("Evidence bucket is not configured.");
    }
    const objectId = (this.deps.idFactory ?? randomUUID)();
    const extension = EXTENSIONS[data.contentType];
    if (!extension) {
      throw new ValidationError("Unsupported content type.");
    }
    const key = `evidence/${data.purpose.toLowerCase()}/${encodeURIComponent(
      principal.userId,
    )}/${objectId}.${extension}`;

    const presigner =
      this.deps.presigner ??
      ((args: {
        bucket: string;
        key: string;
        region: string;
        contentType: string;
        contentLength: number;
        expiresInSeconds: number;
      }) =>
        presignS3Put({
          ...args,
          accessKeyId: process.env.AWS_ACCESS_KEY_ID ?? "",
          secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY ?? "",
          ...(process.env.AWS_SESSION_TOKEN
            ? { sessionToken: process.env.AWS_SESSION_TOKEN }
            : {}),
          now: this.deps.now ? this.deps.now() : new Date(),
        }));

    const uploadUrl = await presigner({
      bucket: this.deps.bucketName,
      key,
      region: this.deps.region,
      contentType: data.contentType,
      contentLength: data.sizeBytes,
      expiresInSeconds: EXPIRY_SECONDS,
    });
    const now = this.deps.now ? this.deps.now() : new Date();
    return {
      uploadUrl,
      objectKey: key,
      expiresAt: new Date(now.getTime() + EXPIRY_SECONDS * 1000).toISOString(),
      requiredHeaders: {
        "content-type": data.contentType,
        "content-length": String(data.sizeBytes),
      },
    };
  }

  async confirm(principal: Principal, input: unknown): Promise<EvidenceRecord> {
    const parsed = UploadConfirmSchema.safeParse(input);
    if (!parsed.success) {
      throw new ValidationError(
        "Invalid upload confirmation payload.",
        parsed.error.issues,
      );
    }
    const data = parsed.data;
    await this.authorizePurpose(principal, data);

    if (!this.deps.bucketName) {
      throw new Error("Evidence bucket is not configured.");
    }

    const prefix = `evidence/${data.purpose.toLowerCase()}/${encodeURIComponent(
      principal.userId,
    )}/`;
    if (
      !data.objectKey.startsWith(prefix) ||
      data.objectKey.includes("..") ||
      data.objectKey.includes("\\")
    ) {
      throw new ForbiddenError(
        "The object key does not belong to this user and upload purpose.",
      );
    }
    const filename = data.objectKey.slice(prefix.length);
    if (!EVIDENCE_FILENAME.test(filename)) {
      throw new ValidationError("Invalid evidence object key.");
    }
    const extension = EXTENSIONS[data.contentType];
    if (!extension || !filename.endsWith(`.${extension}`)) {
      throw new ValidationError(
        "The object key extension does not match the content type.",
      );
    }
    const evidenceId = filename.slice(0, filename.lastIndexOf("."));
    const resourceType =
      data.purpose === "DONATION_EVIDENCE" ? "DONATION" : "TASK";
    const resourceId =
      resourceType === "DONATION" ? data.donationId! : data.taskId!;

    const existing = await this.deps.evidence.get(evidenceId);
    if (existing) {
      if (
        existing.objectKey !== data.objectKey ||
        existing.resourceId !== resourceId ||
        existing.uploadedBy !== principal.userId
      ) {
        throw new ConflictError("Evidence object is already registered.");
      }
      return existing;
    }

    const head = this.deps.headObject
      ? await this.deps.headObject({
          bucket: this.deps.bucketName,
          key: data.objectKey,
          region: this.deps.region,
        })
      : await this.defaultHeadObject(data.objectKey);

    if (head.contentLength !== data.sizeBytes) {
      throw new ValidationError(
        "Uploaded object size does not match the declared size.",
      );
    }
    const actualType = head.contentType.split(";")[0]?.trim().toLowerCase();
    if (actualType !== data.contentType) {
      throw new ValidationError(
        "Uploaded object content type does not match the declared type.",
      );
    }

    const record: EvidenceRecord = {
      evidenceId,
      purpose: data.purpose,
      objectKey: data.objectKey,
      resourceType,
      resourceId,
      uploadedBy: principal.userId,
      contentType: data.contentType,
      sizeBytes: data.sizeBytes,
      status: "UPLOADED",
      createdAt: (this.deps.now ? this.deps.now() : new Date()).toISOString(),
    };
    try {
      await this.deps.evidence.create(record);
    } catch {
      const raced = await this.deps.evidence.get(evidenceId);
      if (
        raced &&
        raced.objectKey === record.objectKey &&
        raced.resourceId === record.resourceId
      ) {
        return raced;
      }
      throw new ConflictError("Evidence object is already registered.");
    }
    return record;
  }

  async getSignedUrl(principal: Principal, evidenceId: string) {
    const evidence = await this.deps.evidence.get(evidenceId);
    if (!evidence) throw new NotFoundError("Evidence not found.");
    await this.authorizePurpose(principal, {
      purpose: evidence.purpose,
      ...(evidence.resourceType === "DONATION"
        ? { donationId: evidence.resourceId }
        : { taskId: evidence.resourceId }),
    });
    if (!this.deps.bucketName) {
      throw new Error("Evidence bucket is not configured.");
    }
    const signer =
      this.deps.readSigner ??
      ((args: {
        method: "GET" | "HEAD";
        bucket: string;
        key: string;
        region: string;
        expiresInSeconds: number;
      }) =>
        args.method === "GET"
          ? presignS3Get({
              bucket: args.bucket,
              key: args.key,
              region: args.region,
              expiresInSeconds: args.expiresInSeconds,
              accessKeyId: process.env.AWS_ACCESS_KEY_ID ?? "",
              secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY ?? "",
              ...(process.env.AWS_SESSION_TOKEN
                ? { sessionToken: process.env.AWS_SESSION_TOKEN }
                : {}),
            })
          : presignS3Head({
              bucket: args.bucket,
              key: args.key,
              region: args.region,
              expiresInSeconds: args.expiresInSeconds,
              accessKeyId: process.env.AWS_ACCESS_KEY_ID ?? "",
              secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY ?? "",
              ...(process.env.AWS_SESSION_TOKEN
                ? { sessionToken: process.env.AWS_SESSION_TOKEN }
                : {}),
            }));
    const url = signer({
      method: "GET",
      bucket: this.deps.bucketName,
      key: evidence.objectKey,
      region: this.deps.region,
      expiresInSeconds: EXPIRY_SECONDS,
    });
    const now = this.deps.now ? this.deps.now() : new Date();
    return {
      url,
      expiresAt: new Date(now.getTime() + EXPIRY_SECONDS * 1000).toISOString(),
      evidence,
    };
  }

  private async defaultHeadObject(key: string) {
    const url = presignS3Head({
      bucket: this.deps.bucketName,
      key,
      region: this.deps.region,
      expiresInSeconds: 60,
      accessKeyId: process.env.AWS_ACCESS_KEY_ID ?? "",
      secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY ?? "",
      ...(process.env.AWS_SESSION_TOKEN
        ? { sessionToken: process.env.AWS_SESSION_TOKEN }
        : {}),
    });
    const response = await fetch(url, { method: "HEAD" });
    if (!response.ok) {
      throw new ValidationError(
        "Uploaded object was not found in evidence storage.",
      );
    }
    const contentLength = Number(response.headers.get("content-length"));
    if (!Number.isFinite(contentLength) || contentLength <= 0) {
      throw new ValidationError("Uploaded object has no valid size.");
    }
    return {
      contentLength,
      contentType: response.headers.get("content-type") ?? "",
    };
  }

  private async authorizePurpose(
    principal: Principal,
    data: PurposeInput,
  ): Promise<void> {
    if (data.purpose === "DONATION_EVIDENCE") {
      if (!data.donationId) {
        throw new ValidationError(
          "donationId is required for donation evidence.",
        );
      }
      const donation = await this.deps.donations.get(data.donationId);
      if (!donation) throw new NotFoundError("Donation not found.");
      if (principal.role === "DONOR") {
        await this.deps.authorizer.requireDonorOwner(
          principal,
          donation.donorUserId,
        );
        return;
      }
      if (principal.role === "CENTRE_STAFF") {
        if (!donation.centreId) {
          throw new ForbiddenError("Donation has no assigned centre.");
        }
        await this.deps.authorizer.requireCentreStaff(
          principal,
          donation.centreId,
        );
        return;
      }
      if (
        isPlatformAdmin(principal) &&
        (await this.deps.authorizer.isActivePlatformAdmin(principal))
      )
        return;
      throw new ForbiddenError("Not allowed to upload donation evidence.");
    }

    if (!data.taskId) {
      throw new ValidationError("taskId is required for task evidence.");
    }
    const task = await this.deps.tasks.get(data.taskId);
    if (!task) throw new NotFoundError("Task not found.");

    if (
      isPlatformAdmin(principal) &&
      (await this.deps.authorizer.isActivePlatformAdmin(principal))
    )
      return;

    if (data.purpose === "DELIVERY_EVIDENCE") {
      if (
        principal.role === "VOLUNTEER" &&
        task.volunteerUserId === principal.userId
      ) {
        return;
      }
      if (principal.role === "SHELTER_STAFF") {
        await this.deps.authorizer.requireShelterStaff(
          principal,
          task.shelterOrgId,
        );
        return;
      }
      if (principal.role === "CENTRE_STAFF") {
        await this.deps.authorizer.requireCentreStaff(principal, task.centreId);
        return;
      }
      throw new ForbiddenError("Not allowed to upload delivery evidence.");
    }

    // RETURN_EVIDENCE
    if (principal.role === "CENTRE_STAFF") {
      await this.deps.authorizer.requireCentreStaff(principal, task.centreId);
      return;
    }
    if (
      principal.role === "VOLUNTEER" &&
      task.volunteerUserId === principal.userId
    ) {
      return;
    }
    if (principal.role === "VOLUNTEER") {
      throw new ForbiddenError(
        "Only the assigned volunteer can upload evidence.",
      );
    }
    await this.deps.authorizer.requirePlatformAdmin(principal);
  }
}

import { randomUUID } from "node:crypto";
import { PublishCommand, SNSClient } from "@aws-sdk/client-sns";
import type { Principal } from "../lib/auth.js";
import type { MembershipReader } from "../lib/authorization.js";
import {
  NotificationRepository,
  type NotificationRecord,
} from "../repositories/notifications.js";

export interface NotifyInput {
  recipientKeys: string[];
  type: string;
  title: string;
  message: string;
  entityType?: string;
  entityId?: string;
  actorUserId?: string;
}

export class NotificationService {
  private sns: SNSClient | null = null;

  constructor(
    private repo: NotificationRepository,
    private memberships: MembershipReader,
    private topicArn?: string,
    private region: string = process.env.AWS_REGION ?? "ap-south-1",
  ) {}

  private getSnsClient(): SNSClient {
    if (!this.sns) {
      this.sns = new SNSClient({ region: this.region });
    }
    return this.sns;
  }

  async notify(
    input: NotifyInput,
  ): Promise<{ sent: number; snsPublished: boolean }> {
    const keys = [...new Set(input.recipientKeys.filter(Boolean))];
    if (keys.length === 0) return { sent: 0, snsPublished: false };

    let snsPublished = false;
    if (this.topicArn) {
      try {
        await this.getSnsClient().send(
          new PublishCommand({
            TopicArn: this.topicArn,
            Subject: input.title.slice(0, 100),
            Message: JSON.stringify({
              type: input.type,
              title: input.title,
              message: input.message,
              entityType: input.entityType,
              entityId: input.entityId,
              recipients: keys,
              timestamp: new Date().toISOString(),
            }),
          }),
        );
        snsPublished = true;
      } catch {
        // Never fail core domain transitions if SNS publish fails, and report accurately.
        snsPublished = false;
      }
    }

    const now = new Date().toISOString();
    await Promise.all(
      keys.map((recipientKey) => {
        const record: NotificationRecord = {
          notificationId: randomUUID(),
          recipientKey,
          type: input.type,
          title: input.title,
          message: input.message,
          ...(input.entityType ? { entityType: input.entityType } : {}),
          ...(input.entityId ? { entityId: input.entityId } : {}),
          ...(input.actorUserId ? { actorUserId: input.actorUserId } : {}),
          read: false,
          snsPublished,
          createdAt: now,
        };
        return this.repo.put(record);
      }),
    );

    return { sent: keys.length, snsPublished };
  }

  async listForPrincipal(principal: Principal): Promise<NotificationRecord[]> {
    const keys = new Set<string>([`USER#${principal.userId}`]);
    if (principal.email) keys.add(`USER#${principal.email}`);
    if (principal.role) keys.add(`ROLE#${principal.role}`);

    const ids = [
      ...new Set([
        principal.userId,
        ...(principal.email ? [principal.email] : []),
      ]),
    ];
    const mLists = await Promise.all(
      ids.map((id) => this.memberships.listByUser(id)),
    );
    for (const m of mLists.flat()) {
      if (m.status === "ACTIVE") {
        keys.add(`ORG#${m.orgId}`);
        if (m.centreId) keys.add(`CENTRE#${m.centreId}`);
        if (m.shelterId) keys.add(`ORG#${m.shelterId}`);
      }
    }

    const lists = await Promise.all(
      [...keys].map((k) => this.repo.listByRecipient(k, 25)),
    );
    const seen = new Set<string>();
    const merged: NotificationRecord[] = [];
    for (const item of lists.flat()) {
      const dedupKey = `${item.recipientKey}#${item.notificationId}`;
      if (seen.has(dedupKey)) continue;
      seen.add(dedupKey);
      merged.push(item);
    }
    return merged
      .sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1))
      .slice(0, 50);
  }
}

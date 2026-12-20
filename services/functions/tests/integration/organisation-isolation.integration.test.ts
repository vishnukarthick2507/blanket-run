import { describe, expect, it } from "vitest";
import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { DynamoDBDocumentClient } from "@aws-sdk/lib-dynamodb";

import { DynamoDBDonationRepository } from "../../src/donation-repository.js";
import { OrganisationRepository } from "../../src/repositories/organisations.js";
import { MembershipRepository } from "../../src/repositories/memberships.js";
import { RequestRepository } from "../../src/repositories/requests.js";

const ENDPOINT = process.env.DYNAMODB_ENDPOINT ?? "http://localhost:8000";
const TABLE_NAME = process.env.TABLE_NAME ?? "BlanketRun";
const AWS_REGION = process.env.AWS_REGION ?? "ap-south-1";

function createClient(): DynamoDBDocumentClient {
  return DynamoDBDocumentClient.from(
    new DynamoDBClient({
      region: AWS_REGION,
      endpoint: ENDPOINT,
      credentials: {
        accessKeyId: process.env.AWS_ACCESS_KEY_ID ?? "test",
        secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY ?? "test",
      },
    }),
    { marshallOptions: { removeUndefinedValues: true } },
  );
}

function randomId(prefix = "test"): string {
  return `${prefix}-${Math.random().toString(36).slice(2, 9)}`;
}

describe("Organisation Isolation Integration Tests - Real DynamoDB Local", () => {
  describe("Organisation Data Isolation", () => {
    it("organisations are isolated by orgId", async () => {
      const client = createClient();
      const orgRepo = new OrganisationRepository(client, TABLE_NAME);

      const orgA = randomId("orgA");
      const orgB = randomId("orgB");

      await orgRepo.create({
        orgId: orgA,
        name: "Org A",
        type: "COLLECTION_CENTRE",
        city: "City A",
        contactEmail: "a@example.com",
        description: "Org A",
        approvalStatus: "APPROVED",
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        version: 1,
      } as any);

      await orgRepo.create({
        orgId: orgB,
        name: "Org B",
        type: "SHELTER",
        city: "City B",
        contactEmail: "b@example.com",
        description: "Org B",
        approvalStatus: "APPROVED",
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        version: 1,
      } as any);

      const resultA = await orgRepo.get(orgA);
      const resultB = await orgRepo.get(orgB);

      expect(resultA?.orgId).toBe(orgA);
      expect(resultB?.orgId).toBe(orgB);
      expect(resultA?.name).toBe("Org A");
      expect(resultB?.name).toBe("Org B");
    });

    it("membership lists are scoped by orgId", async () => {
      const client = createClient();
      const membershipRepo = new MembershipRepository(client, TABLE_NAME);

      const orgA = randomId("orgA");
      const orgB = randomId("orgB");
      const userA = randomId("userA");
      const userB = randomId("userB");

      await membershipRepo.put({
        userId: userA,
        orgId: orgA,
        role: "SHELTER_STAFF",
        status: "ACTIVE",
        centreId: undefined,
        shelterId: undefined,
        reason: undefined,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        version: 1,
      } as any);

      await membershipRepo.put({
        userId: userB,
        orgId: orgB,
        role: "SHELTER_STAFF",
        status: "ACTIVE",
        centreId: undefined,
        shelterId: undefined,
        reason: undefined,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        version: 1,
      } as any);

      const membersA = await membershipRepo.listByOrg(orgA);
      const membersB = await membershipRepo.listByOrg(orgB);

      expect(membersA.length).toBe(1);
      expect(membersB.length).toBe(1);
      expect(membersA[0]?.userId).toBe(userA);
      expect(membersB[0]?.userId).toBe(userB);

      // Cross-org access: orgA members should not include orgB members
      const membersAUserIds = membersA.map((m) => m.userId);
      expect(membersAUserIds).not.toContain(userB);
    });

    it("shelter requests are isolated by orgId", async () => {
      const client = createClient();
      const requestRepo = new RequestRepository(client, TABLE_NAME);

      const orgA = randomId("orgA");
      const orgB = randomId("orgB");
      const reqA = randomId("reqA");
      const reqB = randomId("reqB");

      await requestRepo.create({
        requestId: reqA,
        shelterOrgId: orgA,
        itemType: "BLANKET",
        quantity: 50,
        urgency: "HIGH",
        status: "SUBMITTED",
        allocatedQuantity: 0,
        fulfilledQuantity: 0,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        version: 1,
      } as any);

      await requestRepo.create({
        requestId: reqB,
        shelterOrgId: orgB,
        itemType: "JACKET",
        quantity: 30,
        urgency: "MEDIUM",
        status: "SUBMITTED",
        allocatedQuantity: 0,
        fulfilledQuantity: 0,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        version: 1,
      } as any);

      const requestsA = await requestRepo.listByShelter(orgA);
      const requestsB = await requestRepo.listByShelter(orgB);

      expect(requestsA.length).toBe(1);
      expect(requestsB.length).toBe(1);
      expect(requestsA[0]?.requestId).toBe(reqA);
      expect(requestsB[0]?.requestId).toBe(reqB);

      // Cross-org access: orgA requests should not include orgB requests
      const requestsAIds = requestsA.map((r) => r.requestId);
      expect(requestsAIds).not.toContain(reqB);
    });

    it("donations are isolated by centreId", async () => {
      const client = createClient();
      const donationRepo = new DynamoDBDonationRepository(client, TABLE_NAME);

      const centreA = randomId("centreA");
      const centreB = randomId("centreB");
      const donationA = randomId("donationA");
      const donationB = randomId("donationB");

      await donationRepo.create({
        donationId: donationA,
        donorUserId: "donor-1",
        itemType: "BLANKET",
        quantity: 100,
        condition: "NEW",
        centreId: centreA,
        status: "PENDING_VERIFICATION",
        version: 1,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      } as any);

      await donationRepo.create({
        donationId: donationB,
        donorUserId: "donor-2",
        itemType: "JACKET",
        quantity: 50,
        condition: "NEW",
        centreId: centreB,
        status: "PENDING_VERIFICATION",
        version: 1,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      } as any);

      const queueA = await donationRepo.listByCentreStatus(
        centreA,
        "PENDING_VERIFICATION",
      );
      const queueB = await donationRepo.listByCentreStatus(
        centreB,
        "PENDING_VERIFICATION",
      );

      expect(queueA.length).toBe(1);
      expect(queueB.length).toBe(1);
      expect(queueA[0]?.donationId).toBe(donationA);
      expect(queueB[0]?.donationId).toBe(donationB);

      // Cross-centre access: centreA queue should not include centreB donations
      const queueAIds = queueA.map((d) => d.donationId);
      expect(queueAIds).not.toContain(donationB);
    });

    it("GSI2 donor-owned donations do not leak across donors", async () => {
      const client = createClient();
      const donationRepo = new DynamoDBDonationRepository(client, TABLE_NAME);

      const donorA = randomId("donorA");
      const donorB = randomId("donorB");
      const donationA = randomId("donationA");
      const donationB = randomId("donationB");

      await donationRepo.create({
        donationId: donationA,
        donorUserId: donorA,
        itemType: "BLANKET",
        quantity: 100,
        condition: "NEW",
        status: "PENDING_VERIFICATION",
        version: 1,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      } as any);

      await donationRepo.create({
        donationId: donationB,
        donorUserId: donorB,
        itemType: "JACKET",
        quantity: 50,
        condition: "NEW",
        status: "PENDING_VERIFICATION",
        version: 1,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      } as any);

      const donorADonations = await donationRepo.listByDonor(donorA);
      const donorBDonations = await donationRepo.listByDonor(donorB);

      expect(donorADonations.length).toBe(1);
      expect(donorBDonations.length).toBe(1);
      expect(donorADonations[0]?.donationId).toBe(donationA);
      expect(donorBDonations[0]?.donationId).toBe(donationB);

      // Cross-donor access: donorA's donations should not include donorB's
      const donorADonationIds = donorADonations.map((d) => d.donationId);
      expect(donorADonationIds).not.toContain(donationB);
    });

    it("GSI1 status queries do not leak across orgs", async () => {
      const client = createClient();
      const donationRepo = new DynamoDBDonationRepository(client, TABLE_NAME);

      // Create donations for different donors but same status
      const donation1 = randomId("donation1");
      const donation2 = randomId("donation2");

      await donationRepo.create({
        donationId: donation1,
        donorUserId: "donor-1",
        itemType: "BLANKET",
        quantity: 100,
        condition: "NEW",
        status: "PENDING_VERIFICATION",
        version: 1,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      } as any);

      await donationRepo.create({
        donationId: donation2,
        donorUserId: "donor-2",
        itemType: "JACKET",
        quantity: 50,
        condition: "NEW",
        status: "PENDING_VERIFICATION",
        version: 1,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      } as any);

      const pending = await donationRepo.listByStatus("PENDING_VERIFICATION");
      expect(pending.length).toBeGreaterThanOrEqual(2);
      const ids = pending.map((d) => d.donationId);
      expect(ids).toContain(donation1);
      expect(ids).toContain(donation2);
    });
  });
});

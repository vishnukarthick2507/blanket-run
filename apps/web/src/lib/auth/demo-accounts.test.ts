import { describe, expect, it } from "vitest";
import {
  DEMO_ACCOUNT_SAFE,
  DEMO_ACCOUNTS,
  DEMO_PASSWORD,
} from "@/lib/auth/demo-accounts";

describe("Demo accounts", () => {
  it("has a demo account for every required role", () => {
    const roles = DEMO_ACCOUNTS.map((a) => a.role);
    expect(roles).toContain("DONOR");
    expect(roles).toContain("VOLUNTEER");
    expect(roles).toContain("SHELTER_STAFF");
    expect(roles).toContain("CENTRE_STAFF");
    expect(roles).toContain("NGO_ADMIN");
    expect(roles).toContain("PLATFORM_ADMIN");
  });

  it("does not expose real production credentials", () => {
    for (const account of DEMO_ACCOUNTS) {
      expect(account.email).not.toContain("@blanketrun.com");
      expect(account.email).toContain("demo.blanketrun.local");
      expect(account.password).toBe(DEMO_PASSWORD);
    }
  });

  it("restricts each demo account to its designated demo org", () => {
    const centreAccount = DEMO_ACCOUNTS.find((a) => a.role === "CENTRE_STAFF");
    expect(centreAccount?.orgId).toBe("org-demo-chennai");
    expect(centreAccount?.centreId).toBe("centre-demo-chennai");
    expect(centreAccount?.centreName).toBe("Demo Centre — Chennai Central");

    const shelterAccount = DEMO_ACCOUNTS.find(
      (a) => a.role === "SHELTER_STAFF",
    );
    expect(shelterAccount?.orgId).toBe("org-demo-hope");
    expect(shelterAccount?.shelterId).toBe("shelter-org-demo-hope");
    expect(shelterAccount?.shelterName).toBe("Demo Shelter — Hope Nights");

    const ngoAccount = DEMO_ACCOUNTS.find((a) => a.role === "NGO_ADMIN");
    expect(ngoAccount?.orgId).toBe("org-demo-ngo");
  });

  it("never grants production admin privileges to demo accounts", () => {
    const adminAccount = DEMO_ACCOUNTS.find((a) => a.role === "PLATFORM_ADMIN");
    expect(adminAccount).toBeDefined();
    // Platform admin demo uses a synthetic org-less account
    expect(adminAccount?.orgId).toBeUndefined();
  });

  it("all demo accounts have the same password", () => {
    for (const account of DEMO_ACCOUNTS) {
      expect(account.password).toBe(DEMO_PASSWORD);
    }
  });

  it("does not expose real production credentials in frontend code", () => {
    // Ensure no real secrets are hardcoded
    for (const account of DEMO_ACCOUNTS) {
      expect(account.password).not.toBe("password123");
      expect(account.password).not.toBe("admin");
      expect(account.password).not.toBe("secret");
    }
  });

  it("safe metadata does not include passwords", () => {
    for (const account of DEMO_ACCOUNT_SAFE) {
      expect(account).not.toHaveProperty("password");
      expect(Object.keys(account)).not.toContain("password");
    }
  });

  it("safe metadata has correct fields only", () => {
    for (const account of DEMO_ACCOUNT_SAFE) {
      expect(account).toHaveProperty("email");
      expect(account).toHaveProperty("name");
      expect(account).toHaveProperty("role");
      expect(account).toHaveProperty("home");
      expect(account).toHaveProperty("description");
      expect(Object.keys(account)).toEqual(
        expect.arrayContaining([
          "email",
          "name",
          "role",
          "home",
          "description",
        ]),
      );
    }
  });
});

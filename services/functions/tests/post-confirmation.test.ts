import { describe, expect, it, vi } from "vitest";

import {
  createPostConfirmationHandler,
  resolveSelfServiceRole,
} from "../src/cognito-post-confirmation.js";

describe("Cognito Post Confirmation role assignment", () => {
  it("allows only DONOR or VOLUNTEER from public sign-up metadata", () => {
    expect(resolveSelfServiceRole("VOLUNTEER")).toBe("VOLUNTEER");
    expect(resolveSelfServiceRole("DONOR")).toBe("DONOR");
    expect(resolveSelfServiceRole(undefined)).toBe("DONOR");
    expect(resolveSelfServiceRole("PLATFORM_ADMIN")).toBe("DONOR");
    expect(resolveSelfServiceRole("CENTRE_STAFF")).toBe("DONOR");
    expect(resolveSelfServiceRole("SHELTER_STAFF")).toBe("DONOR");
    expect(resolveSelfServiceRole("NGO_ADMIN")).toBe("DONOR");
  });

  it("assigns the role from confirmed sign-up metadata", async () => {
    const update = vi.fn(async () => {});
    const handler = createPostConfirmationHandler(update);
    const event = {
      triggerSource: "PostConfirmation_ConfirmSignUp",
      userPoolId: "ap-south-1_staging",
      userName: "user@example.test",
      request: { clientMetadata: { requestedRole: "VOLUNTEER" } },
    };

    await expect(handler(event)).resolves.toBe(event);
    expect(update).toHaveBeenCalledWith({
      userPoolId: "ap-south-1_staging",
      username: "user@example.test",
      role: "VOLUNTEER",
    });
  });

  it("downgrades a privileged role request to DONOR", async () => {
    const update = vi.fn(async () => {});
    const handler = createPostConfirmationHandler(update);

    await handler({
      triggerSource: "PostConfirmation_ConfirmSignUp",
      userPoolId: "ap-south-1_staging",
      userName: "attacker@example.test",
      request: { clientMetadata: { requestedRole: "PLATFORM_ADMIN" } },
    });

    expect(update).toHaveBeenCalledWith({
      userPoolId: "ap-south-1_staging",
      username: "attacker@example.test",
      role: "DONOR",
    });
  });

  it("ignores unrelated trigger sources", async () => {
    const update = vi.fn(async () => {});
    const handler = createPostConfirmationHandler(update);

    await handler({ triggerSource: "PostConfirmation_ConfirmForgotPassword" });

    expect(update).not.toHaveBeenCalled();
  });

  it("throws when the event has no user identity", async () => {
    const handler = createPostConfirmationHandler(vi.fn(async () => {}));

    await expect(
      handler({ triggerSource: "PostConfirmation_ConfirmSignUp" }),
    ).rejects.toThrow(/missing user identity/i);
  });
});

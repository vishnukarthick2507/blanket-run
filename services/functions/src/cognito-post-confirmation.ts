import {
  AdminUpdateUserAttributesCommand,
  CognitoIdentityProviderClient,
} from "@aws-sdk/client-cognito-identity-provider";

export interface PostConfirmationEvent {
  triggerSource?: string;
  userPoolId?: string;
  userName?: string;
  request?: {
    userAttributes?: Record<string, string>;
    clientMetadata?: Record<string, string>;
  };
  response?: Record<string, unknown>;
}

export type SelfServiceRole = "DONOR" | "VOLUNTEER";

/**
 * Public registration can only create self-service roles. Any other requested
 * role, including a privileged role, is ignored and becomes DONOR.
 */
export function resolveSelfServiceRole(requested: unknown): SelfServiceRole {
  return requested === "VOLUNTEER" ? "VOLUNTEER" : "DONOR";
}

export function createPostConfirmationHandler(
  updateUserAttributes: (input: {
    userPoolId: string;
    username: string;
    role: SelfServiceRole;
  }) => Promise<void>,
) {
  return async (
    event: PostConfirmationEvent,
  ): Promise<PostConfirmationEvent> => {
    if (event.triggerSource !== "PostConfirmation_ConfirmSignUp") {
      return event;
    }

    const userPoolId = event.userPoolId ?? process.env.COGNITO_USER_POOL_ID;
    const username = event.userName ?? event.request?.userAttributes?.sub;
    if (!userPoolId || !username) {
      throw new Error("Post confirmation event is missing user identity.");
    }

    const role = resolveSelfServiceRole(
      event.request?.clientMetadata?.requestedRole,
    );
    await updateUserAttributes({ userPoolId, username, role });
    return event;
  };
}

export const handler = createPostConfirmationHandler(
  async ({ userPoolId, username, role }) => {
    const client = new CognitoIdentityProviderClient({
      region: process.env.AWS_REGION ?? "ap-south-1",
    });
    await client.send(
      new AdminUpdateUserAttributesCommand({
        UserPoolId: userPoolId,
        Username: username,
        UserAttributes: [{ Name: "custom:role", Value: role }],
      }),
    );
  },
);

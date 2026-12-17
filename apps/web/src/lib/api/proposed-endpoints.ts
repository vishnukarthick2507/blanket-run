/**
 * Proposed endpoints that are NOT in docs/API-CONTRACT.md yet.
 * The HTTP data provider does not call these. They need backend approval first.
 * The development mock provider implements the matching behaviour so pages can
 * be built and tested before the backend work lands.
 */
export const PROPOSED_ENDPOINTS = {
  listOrganisations: {
    method: "GET",
    path: "/v1/admin/organisations",
    purpose: "List organisations for platform-admin approval and management.",
  },
  reviewOrganisation: {
    method: "POST",
    path: "/v1/admin/organisations/{orgId}/review",
    purpose: "Approve or reject an organisation (audited).",
  },
  listUsers: {
    method: "GET",
    path: "/v1/admin/users",
    purpose:
      "List users and organisation memberships for platform-admin management.",
  },
  listLedger: {
    method: "GET",
    path: "/v1/centres/{centreId}/inventory/ledger",
    purpose: "Read the append-only inventory ledger for a centre.",
  },
  adjustInventory: {
    method: "POST",
    path: "/v1/centres/{centreId}/inventory/adjustments",
    purpose: "Audited manual stock adjustment with a reason.",
  },
  getTask: {
    method: "GET",
    path: "/v1/tasks/{taskId}",
    purpose: "Read one delivery task with its event history.",
  },
  listTasksAwaitingReceipt: {
    method: "GET",
    path: "/v1/tasks?scope=awaiting_receipt",
    purpose:
      "List deliveries in transit that wait for shelter receipt confirmation.",
  },
  submitContactMessage: {
    method: "POST",
    path: "/v1/contact",
    purpose: "Store or forward a public contact-form message.",
  },
  authSession: {
    method: "POST",
    path: "Cognito Hosted UI / Amplify Auth",
    purpose:
      "Sign in and register through Amazon Cognito; the contract has no auth endpoints.",
  },
} as const;

export type ProposedEndpointKey = keyof typeof PROPOSED_ENDPOINTS;

export function notImplementedMessage(key: ProposedEndpointKey): string {
  const endpoint = PROPOSED_ENDPOINTS[key];
  return `${endpoint.method} ${endpoint.path} is proposed and awaits backend approval. ${endpoint.purpose}`;
}

import type { APIGatewayProxyEventV2 } from "aws-lambda";
import { json, parseJsonBody, pathParam } from "../lib/http.js";
import { getCtx, getPrincipal } from "./common.js";
import { UploadService } from "../services/uploads.js";

function uploadService(ctx: ReturnType<typeof getCtx>) {
  return new UploadService({
    authorizer: ctx.authorizer,
    donations: ctx.donations,
    tasks: ctx.tasks,
    evidence: ctx.evidence,
    bucketName: ctx.config.evidenceBucketName,
    region: ctx.config.region,
  });
}

export async function presignUploadHandler(event: APIGatewayProxyEventV2) {
  const ctx = getCtx();
  const principal = await getPrincipal(event);
  return json(
    200,
    await uploadService(ctx).presign(principal, parseJsonBody(event)),
  );
}

export async function confirmUploadHandler(event: APIGatewayProxyEventV2) {
  const ctx = getCtx();
  const principal = await getPrincipal(event);
  return json(
    201,
    await uploadService(ctx).confirm(principal, parseJsonBody(event)),
  );
}

export async function getEvidenceUrlHandler(event: APIGatewayProxyEventV2) {
  const ctx = getCtx();
  const principal = await getPrincipal(event);
  return json(
    200,
    await uploadService(ctx).getSignedUrl(
      principal,
      pathParam(event, "evidenceId"),
    ),
  );
}

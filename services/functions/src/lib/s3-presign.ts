// Minimal AWS Signature Version 4 query-string presigner for S3.
// Avoids accepting arbitrary keys: callers pass only a server-generated key.

import { createHash, createHmac } from "node:crypto";

export interface PresignPutInput {
  bucket: string;
  key: string;
  region: string;
  contentType: string;
  contentLength: number;
  expiresInSeconds: number;
  accessKeyId: string;
  secretAccessKey: string;
  sessionToken?: string;
  now?: Date;
}

export interface PresignReadInput {
  bucket: string;
  key: string;
  region: string;
  expiresInSeconds: number;
  accessKeyId: string;
  secretAccessKey: string;
  sessionToken?: string;
  now?: Date;
}

function sha256Hex(value: string): string {
  return createHash("sha256").update(value, "utf8").digest("hex");
}

function hmac(key: string | Buffer, value: string): Buffer {
  return createHmac("sha256", key).update(value, "utf8").digest();
}

function encodeRfc3986(value: string): string {
  return encodeURIComponent(value).replace(
    /[!'()*]/g,
    (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`,
  );
}

export function encodeS3KeyPath(key: string): string {
  return key
    .split("/")
    .map((segment) => encodeRfc3986(segment))
    .join("/");
}

function validateKey(bucket: string, key: string): void {
  if (!bucket) throw new Error("Missing evidence bucket name.");
  if (!key || key.startsWith("/") || key.includes("..")) {
    throw new Error("Invalid evidence object key.");
  }
}

function buildPresignedUrl(
  method: "PUT" | "GET" | "HEAD",
  input: {
    bucket: string;
    key: string;
    region: string;
    expiresInSeconds: number;
    signedHeaders: string;
    canonicalHeaders: string;
    accessKeyId: string;
    secretAccessKey: string;
    sessionToken?: string;
    now?: Date;
  },
): string {
  if (!input.accessKeyId || !input.secretAccessKey) {
    throw new Error("Missing AWS credentials for object signing.");
  }
  const now = input.now ?? new Date();
  const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, "");
  const dateStamp = amzDate.slice(0, 8);
  const host = `${input.bucket}.s3.${input.region}.amazonaws.com`;
  const canonicalUri = `/${encodeS3KeyPath(input.key)}`;
  const credentialScope = `${dateStamp}/${input.region}/s3/aws4_request`;

  const queryPairs: Array<[string, string]> = [
    ["X-Amz-Algorithm", "AWS4-HMAC-SHA256"],
    ["X-Amz-Credential", `${input.accessKeyId}/${credentialScope}`],
    ["X-Amz-Date", amzDate],
    ["X-Amz-Expires", String(input.expiresInSeconds)],
  ];
  if (input.sessionToken) {
    queryPairs.push(["X-Amz-Security-Token", input.sessionToken]);
  }
  queryPairs.push(["X-Amz-SignedHeaders", input.signedHeaders]);
  queryPairs.sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));

  const canonicalQuery = queryPairs
    .map(([k, v]) => `${encodeRfc3986(k)}=${encodeRfc3986(v)}`)
    .join("&");

  const canonicalRequest =
    `${method}\n${canonicalUri}\n${canonicalQuery}\n${input.canonicalHeaders}\n` +
    `${input.signedHeaders}\nUNSIGNED-PAYLOAD`;

  const stringToSign =
    `AWS4-HMAC-SHA256\n${amzDate}\n${credentialScope}\n` +
    sha256Hex(canonicalRequest);

  const kDate = hmac(`AWS4${input.secretAccessKey}`, dateStamp);
  const kRegion = hmac(kDate, input.region);
  const kService = hmac(kRegion, "s3");
  const kSigning = hmac(kService, "aws4_request");
  const signature = createHmac("sha256", kSigning)
    .update(stringToSign, "utf8")
    .digest("hex");

  return `https://${host}${canonicalUri}?${canonicalQuery}&X-Amz-Signature=${signature}`;
}

export function presignS3Put(input: PresignPutInput): string {
  validateKey(input.bucket, input.key);
  if (!input.accessKeyId || !input.secretAccessKey) {
    throw new Error("Missing AWS credentials for upload signing.");
  }
  const host = `${input.bucket}.s3.${input.region}.amazonaws.com`;
  return buildPresignedUrl("PUT", {
    bucket: input.bucket,
    key: input.key,
    region: input.region,
    expiresInSeconds: input.expiresInSeconds,
    signedHeaders: "content-length;content-type;host",
    canonicalHeaders:
      `content-length:${input.contentLength}\n` +
      `content-type:${input.contentType.toLowerCase()}\n` +
      `host:${host}\n`,
    accessKeyId: input.accessKeyId,
    secretAccessKey: input.secretAccessKey,
    ...(input.sessionToken ? { sessionToken: input.sessionToken } : {}),
    ...(input.now ? { now: input.now } : {}),
  });
}

function presignRead(method: "GET" | "HEAD", input: PresignReadInput): string {
  validateKey(input.bucket, input.key);
  const host = `${input.bucket}.s3.${input.region}.amazonaws.com`;
  return buildPresignedUrl(method, {
    bucket: input.bucket,
    key: input.key,
    region: input.region,
    expiresInSeconds: input.expiresInSeconds,
    signedHeaders: "host",
    canonicalHeaders: `host:${host}\n`,
    accessKeyId: input.accessKeyId,
    secretAccessKey: input.secretAccessKey,
    ...(input.sessionToken ? { sessionToken: input.sessionToken } : {}),
    ...(input.now ? { now: input.now } : {}),
  });
}

export function presignS3Get(input: PresignReadInput): string {
  return presignRead("GET", input);
}

export function presignS3Head(input: PresignReadInput): string {
  return presignRead("HEAD", input);
}

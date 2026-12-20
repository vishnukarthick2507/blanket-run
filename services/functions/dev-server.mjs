// Local development server that wraps the compiled Blanket Run Lambda handler.
// Use this to run the frontend against the real backend code without deploying.
//
// Usage:
//   1. Build the functions package: pnpm --filter @blanket-run/functions build
//   2. Set environment variables:
//   3. node services/functions/dev-server.mjs
//   4. Point the frontend at http://127.0.0.1:3001 (set NEXT_PUBLIC_API_BASE_URL).
//
// Required env (example - see apps/web/.env.example):
//   TABLE_NAME=BlanketRun
//   AWS_REGION=ap-south-1
//   AWS_ACCESS_KEY_ID=test
//   AWS_SECRET_ACCESS_KEY=test
//   DYNAMODB_ENDPOINT=http://localhost:8000
//   STAGE=dev
//   ALLOWED_ORIGINS=http://localhost:3000
//   PORT=3001
//
// Notes:
// - When COGNITO_USER_POOL_ID is unset, the backend uses the DevTokenVerifier,
//   which accepts tokens of the form "test:<userId>:<role>".
// - S3 upload presigning requires real AWS credentials and a bucket; that flow
//   is unverified without AWS.

import { createServer } from "node:http";
import { handler } from "./dist/handler.js";

const PORT = Number(process.env.PORT || 3001);

function toLambdaEvent(req, body) {
  const url = new URL(req.url, `http://${req.headers.host || "localhost"}`);
  const method = req.method || "GET";
  const headers = {};
  for (const [k, v] of Object.entries(req.headers)) {
    if (v !== undefined) headers[k] = Array.isArray(v) ? v.join(",") : v;
  }
  return {
    version: "2.0",
    routeKey: `${method} ${url.pathname}`,
    rawPath: url.pathname,
    rawQueryString: url.search.startsWith("?") ? url.search.slice(1) : "",
    headers,
    body: body ? body.toString("utf8") : undefined,
    isBase64Encoded: false,
    requestContext: {
      requestId: `local-${Date.now()}`,
      http: {
        method,
        path: url.pathname,
        domainName: "localhost",
        requestId: `local-${Date.now()}`,
        accountId: "123456789012",
        time: new Date().toUTCString(),
        timeEpoch: Date.now(),
        identity: {},
      },
    },
    pathParameters: undefined,
    queryStringParameters: Object.fromEntries(url.searchParams.entries()),
  };
}

const server = createServer(async (req, res) => {
  const chunks = [];
  req.on("data", (c) => chunks.push(c));
  req.on("end", async () => {
    const body = chunks.length ? Buffer.concat(chunks) : null;
    const event = toLambdaEvent(req, body);
    try {
      const result = await handler(event);
      const statusCode = result.statusCode || 200;
      const headers = result.headers || {};
      res.statusCode = statusCode;
      for (const [k, v] of Object.entries(headers)) {
        if (v !== undefined) res.setHeader(k, v);
      }
      if (!res.getHeader("content-type")) {
        res.setHeader("content-type", "application/json");
      }
      res.end(result.body || "");
    } catch (err) {
      console.error("Handler error:", err);
      res.statusCode = 500;
      res.setHeader("content-type", "application/json");
      res.end(
        JSON.stringify({
          error: { code: "INTERNAL_ERROR", message: String(err) },
        }),
      );
    }
  });
});

server.listen(PORT, "127.0.0.1", () => {
  console.log(
    `Blanket Run local API server listening on http://127.0.0.1:${PORT}`,
  );
  console.log(`TABLE_NAME=${process.env.TABLE_NAME || "(unset)"}`);
  console.log(
    `DYNAMODB_ENDPOINT=${process.env.DYNAMODB_ENDPOINT || "(default)"}`,
  );
});

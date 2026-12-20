import { afterEach, describe, expect, it } from "vitest";
import { healthHandler } from "../src/handlers/health.js";

describe("API health endpoint", () => {
  const originalStage = process.env.STAGE;

  afterEach(() => {
    if (originalStage === undefined) delete process.env.STAGE;
    else process.env.STAGE = originalStage;
  });

  it("returns healthy without database configuration", async () => {
    process.env.STAGE = "staging";
    const result = await healthHandler({} as never);
    expect(result.statusCode).toBe(200);
    expect(JSON.parse(result.body ?? "")).toEqual({
      data: {
        status: "ok",
        service: "blanket-run-api",
        stage: "staging",
      },
      meta: {},
    });
  });
});

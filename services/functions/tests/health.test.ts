import { describe, expect, it } from "vitest";
import { handler } from "../src/health.js";

describe("health handler", () => {
  it("returns a successful health response", async () => {
    const result = await handler({} as never);

    expect(result.statusCode).toBe(200);
    expect(result.headers).toHaveProperty("content-type", "application/json");
    expect(JSON.parse(result.body ?? "")).toEqual({
      data: {
        status: "ok",
        service: "blanket-run-api",
      },
      meta: {},
    });
  });
});

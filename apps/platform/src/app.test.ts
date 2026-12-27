import { healthResponseSchema } from "@universe/shared";
import { afterAll, describe, expect, it } from "vitest";
import { buildApp } from "./app.js";

import { testDatabase } from "./test-database.test-helper.js";
const { db, client } = await testDatabase();
const app = await buildApp({ db });
afterAll(async () => {
  await app.close();
  await client.close();
});

describe("platform", () => {
  it("GET /health responds ok", async () => {
    const res = await app.inject({ method: "GET", url: "/health" });
    expect(res.statusCode).toBe(200);
    expect(healthResponseSchema.parse(res.json()).service).toBe("platform");
  });

  it("publishes the OpenAPI document with /health", async () => {
    const res = await app.inject({ method: "GET", url: "/docs/json" });
    expect(res.statusCode).toBe(200);
    expect(res.json().paths).toHaveProperty("/health");
    for (const path of [
      "/api/steam",
      "/api/proposals",
      "/api/proposals/{id}/vote",
      "/api/tokens",
      "/api/proposals/{id}/files",
    ])
      expect(res.json().paths).toHaveProperty(path);
  });
});

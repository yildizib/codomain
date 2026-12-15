import { readFile } from "node:fs/promises";
import { expect, expectTypeOf, it } from "vitest";
import { createApiApplication } from "../apps/api/src/api.module";
import { createPanelApi } from "../apps/web/src/api-client";
import { createRestClient } from "../contracts/src/client";
import { serviceStatusSchema } from "../contracts/src/rest";

it("serves the published OpenAPI document and a status consumed by the typed web client", async () => {
  const app = await createApiApplication();
  try {
    await app.listen(0, "127.0.0.1");
    const origin = await app.getUrl();
    const client = createPanelApi(origin);
    const status = await client.GET("/api/v1/status");

    expectTypeOf(status.data).toEqualTypeOf<{ status: "ok" } | undefined>();
    expect(status.response.status).toBe(200);
    expect(status.data).toEqual({ status: "ok" });
    expect(serviceStatusSchema.safeParse(status.data).success).toBe(true);

    const published = await fetch(`${origin}/api/v1/openapi.json`);
    const generated = await readFile(
      new URL("../contracts/openapi.json", import.meta.url),
      "utf8",
    );
    expect(published.status).toBe(200);
    expect(await published.json()).toEqual(JSON.parse(generated));
  } finally {
    await app.close();
  }
});

it("rejects status values and fields outside the public response contract", () => {
  expect(serviceStatusSchema.safeParse({ status: "ready" }).success).toBe(
    false,
  );
  expect(
    serviceStatusSchema.safeParse({ status: "ok", details: {} }).success,
  ).toBe(false);
});

it("passes the generated route and method through the configured transport", async () => {
  const client = createRestClient({
    baseUrl: "https://panel.example",
    fetch: (request) => {
      expect(request.url).toBe("https://panel.example/api/v1/status");
      expect(request.method).toBe("GET");
      return Promise.resolve(Response.json({ status: "ok" }));
    },
  });
  const { data } = await client.GET("/api/v1/status");
  expect(data).toEqual({ status: "ok" });
});

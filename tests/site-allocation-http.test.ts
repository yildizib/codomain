import { expect, it, vi } from "vitest";
import { createApiApplication } from "../apps/api/src/api.module";
import { createAccountRuntime } from "../apps/api/src/account-runtime";

vi.mock("../apps/api/src/account-runtime", () => ({
  createAccountRuntime: vi.fn(),
}));

it("requires an owner session, same-origin CSRF and an idempotency key to create a site", async () => {
  const origin = "https://panel.example.test";
  const token = "s".repeat(43);
  const key = crypto.randomUUID();
  const owner = { id: crypto.randomUUID() };
  const created = { status: "created", hostname: "atlas.example.test" };
  const createSite = vi
    .fn()
    .mockResolvedValueOnce({ status: "result", result: created })
    .mockResolvedValueOnce({ status: "conflict" });
  const changeSiteLifecycle = vi
    .fn()
    .mockResolvedValueOnce({
      status: "result",
      result: { status: "deletion-pending" },
    })
    .mockResolvedValueOnce({ status: "conflict" });
  const siteCatalog = vi.fn().mockResolvedValue([]);
  const storageUse = vi.fn().mockResolvedValue({
    usedBytes: "1",
    availableBytes: "2",
    totalBytes: "3",
  });
  const readDraftLease = vi
    .fn()
    .mockResolvedValueOnce({ status: "read", revision: 0, lease: null })
    .mockResolvedValueOnce({ status: "not-found" });
  const releaseDraftLease = vi
    .fn()
    .mockResolvedValueOnce({ status: "result", result: { status: "released" } })
    .mockResolvedValueOnce({ status: "conflict" })
    .mockResolvedValueOnce({
      status: "result",
      result: { status: "not-found" },
    });
  const listCredentials = vi.fn().mockResolvedValue([]);
  const changeCredentials = vi
    .fn()
    .mockResolvedValueOnce({ status: "result", result: { status: "issued" } })
    .mockResolvedValueOnce({ status: "conflict" });
  vi.mocked(createAccountRuntime).mockResolvedValueOnce({
    panelOrigin: origin,
    verifiedOwner: async (candidate: string) =>
      candidate === token ? { owner, session: {} } : undefined,
    sessions: {
      matchesCsrf: (_session: unknown, candidate: string) =>
        candidate === "proof",
    },
    createSite,
    changeSiteLifecycle,
    siteCatalog,
    storageUse,
    readDraftLease,
    releaseDraftLease,
    mcpCredentialManagement: {
      list: listCredentials,
      change: changeCredentials,
    },
  } as unknown as Awaited<ReturnType<typeof createAccountRuntime>>);

  const app = await createApiApplication();
  try {
    await app.listen(0, "127.0.0.1");
    const url = `${await app.getUrl()}/api/v1/sites`;
    const input = { name: "Atlas", label: "atlas" };
    const post = (
      headers: Record<string, string>,
      body: object = input,
      target = url,
    ) =>
      fetch(target, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Origin: origin,
          ...headers,
        },
        body: JSON.stringify(body),
      });
    const cookie = { Cookie: `__Host-codomain-session=${token}` };
    const csrf = { ...cookie, "X-CSRF-Token": "proof" };
    const verified = { ...csrf, "Idempotency-Key": key };
    expect((await post({})).status).toBe(401);
    expect((await post(cookie)).status).toBe(403);
    expect(
      (await post({ ...verified, Origin: "https://wrong.example.test" }))
        .status,
    ).toBe(403);
    expect((await post(csrf)).status).toBe(400);
    expect((await post(verified, { ...input, owner: "forged" })).status).toBe(
      400,
    );
    const response = await post(verified);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await response.json()).toEqual(created);
    expect(createSite).toHaveBeenCalledExactlyOnceWith(owner.id, key, input);
    expect(
      (await post(verified, { ...input, description: "Different" })).status,
    ).toBe(409);
    const lifecycle = `${url}/lifecycle`;
    expect((await fetch(lifecycle)).status).toBe(401);
    const list = await fetch(lifecycle, { headers: cookie });
    expect(list.headers.get("cache-control")).toBe("no-store");
    expect(await list.json()).toEqual([]);
    expect(siteCatalog).toHaveBeenCalledExactlyOnceWith(owner.id);
    const storage = `${url.replace(/sites$/, "")}account/storage`;
    expect((await fetch(storage)).status).toBe(401);
    const storageResponse = await fetch(storage, { headers: cookie });
    expect(storageResponse.headers.get("cache-control")).toBe("no-store");
    expect(await storageResponse.json()).toEqual({
      usedBytes: "1",
      availableBytes: "2",
      totalBytes: "3",
    });
    expect(storageUse).toHaveBeenCalledExactlyOnceWith(owner.id);
    const purge = {
      siteId: crypto.randomUUID(),
      action: "purge",
      confirmation: "atlas",
    };
    expect((await post(cookie, purge, lifecycle)).status).toBe(403);
    expect(
      (await post(verified, { ...purge, owner: "forged" }, lifecycle)).status,
    ).toBe(400);
    expect(await (await post(verified, purge, lifecycle)).json()).toEqual({
      status: "deletion-pending",
    });
    expect(changeSiteLifecycle).toHaveBeenCalledExactlyOnceWith(
      owner.id,
      key,
      purge,
    );
    expect((await post(verified, purge, lifecycle)).status).toBe(409);
    const draftLease = `${url}/${purge.siteId}/draft-lease`;
    const forceRelease = { leaseId: crypto.randomUUID(), processing: "cancel" };
    expect((await fetch(draftLease)).status).toBe(401);
    expect(
      (await fetch(`${url}/invalid/draft-lease`, { headers: cookie })).status,
    ).toBe(400);
    const lease = await fetch(draftLease, { headers: cookie });
    expect(lease.headers.get("cache-control")).toBe("no-store");
    expect(await lease.json()).toEqual({
      status: "read",
      revision: 0,
      lease: null,
    });
    expect(readDraftLease).toHaveBeenCalledExactlyOnceWith(
      owner.id,
      purge.siteId,
    );
    expect((await fetch(draftLease, { headers: cookie })).status).toBe(404);
    expect((await post(cookie, forceRelease, draftLease)).status).toBe(403);
    expect(
      (await post(verified, { ...forceRelease, owner: "forged" }, draftLease))
        .status,
    ).toBe(400);
    expect(
      await (await post(verified, forceRelease, draftLease)).json(),
    ).toEqual({ status: "released" });
    expect(releaseDraftLease).toHaveBeenCalledExactlyOnceWith(
      owner.id,
      purge.siteId,
      key,
      forceRelease,
    );
    expect((await post(verified, forceRelease, draftLease)).status).toBe(409);
    expect((await post(verified, forceRelease, draftLease)).status).toBe(404);
    const credentials = `${await app.getUrl()}/api/v1/account/mcp-credentials`;
    expect((await fetch(credentials)).status).toBe(401);
    const credentialList = await fetch(credentials, { headers: cookie });
    expect(credentialList.headers.get("cache-control")).toBe("no-store");
    expect(await credentialList.json()).toEqual([]);
    expect(listCredentials).toHaveBeenCalledExactlyOnceWith(owner.id);
    const issue = { action: "issue", name: "Assistant" };
    expect((await post(cookie, issue, credentials)).status).toBe(403);
    expect(
      (await post(verified, { ...issue, owner: "forged" }, credentials)).status,
    ).toBe(400);
    const issued = await post(verified, issue, credentials);
    expect(issued.headers.get("cache-control")).toBe("no-store");
    expect(await issued.json()).toEqual({ status: "issued" });
    expect(changeCredentials).toHaveBeenCalledExactlyOnceWith(owner.id, key, {
      ...issue,
      days: 90,
    });
    expect((await post(verified, issue, credentials)).status).toBe(409);
  } finally {
    await app.close();
  }
});

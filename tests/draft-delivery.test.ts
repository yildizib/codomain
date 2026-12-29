import { expect, it, vi } from "vitest";
import { createDraftDelivery } from "../apps/api/src/draft-delivery";
import { DraftDeliveryController } from "../apps/api/src/draft-delivery.controller";
import {
  draftPathCandidates,
  draftUrl,
  parseDraftHostname,
} from "../modules/publishing/src/domain/draft-delivery";
import {
  ensureDraftLink,
  revokeDraftLink,
  rotateDraftLink,
} from "../modules/publishing/src/infrastructure/draft-links";
import { DraftLinks1765756806600 } from "../modules/publishing/src/infrastructure/migrations/1765756806600-draft-links";

it("binds the private capability to an exact site label and platform suffix", () => {
  const token = "a".repeat(48);
  const host = `draft-${token}.portfolio.codomain.test`;

  expect(draftUrl(token, "portfolio", "codomain.test")).toBe(`http://${host}`);
  expect(parseDraftHostname(host.toUpperCase(), "codomain.test")).toEqual({
    token,
    siteLabel: "portfolio",
  });
  expect(
    parseDraftHostname(`${host}.example.test`, "codomain.test"),
  ).toBeUndefined();
  expect(
    parseDraftHostname(
      `draft-${token}.foo.portfolio.codomain.test`,
      "codomain.test",
    ),
  ).toBeUndefined();
  expect(
    parseDraftHostname("portfolio.codomain.test", "codomain.test"),
  ).toBeUndefined();
});

it("checks the exact case-sensitive file before the corresponding directory index", () => {
  expect(draftPathCandidates("/")).toEqual(["index.html"]);
  expect(draftPathCandidates("/Gallery")).toEqual([
    "Gallery",
    "Gallery/index.html",
  ]);
  expect(draftPathCandidates("/Gallery/")).toEqual(["Gallery/index.html"]);
  expect(draftPathCandidates("/%47allery/index.html")).toEqual([
    "Gallery/index.html",
    "Gallery/index.html/index.html",
  ]);
});

it.each([
  "Gallery/",
  "//",
  "/a//b",
  "/a/../b",
  "/a/%2e%2e/b",
  "/a%2fb",
  "/a%5cb",
  "/a\\b",
  "/%00",
  "/%ff",
])("rejects a malformed or ambiguous request path: %s", (path) =>
  expect(draftPathCandidates(path)).toEqual([]),
);

it("resolves a verified file only after confirming the capability, current draft and site owner", async () => {
  const token = "a".repeat(48);
  const host = `draft-${token}.portfolio.codomain.test`;
  const sha256 = "b".repeat(64);
  const site = {
    id: crypto.randomUUID(),
    accountId: crypto.randomUUID(),
    linkGeneration: 3,
    state: "online",
  };
  const draft = { id: crypto.randomUUID(), revision: 2 };
  const address = { siteId: site.id, label: "portfolio" };
  const reads = {
    Site: {
      findOneBy: vi.fn().mockResolvedValue(site),
      findOne: vi.fn().mockResolvedValue(site),
    },
    HostnameClaim: {
      findOneBy: vi.fn().mockResolvedValue(address),
      findOneByOrFail: vi.fn().mockResolvedValue(address),
    },
    PasswordAccount: {
      findOne: vi
        .fn()
        .mockResolvedValue({ verifiedAt: new Date(), deletionDueAt: null }),
    },
    SiteDraft: { findOneBy: vi.fn().mockResolvedValue(draft) },
    DraftLink: { findOneBy: vi.fn().mockResolvedValue({ token }) },
    SiteVersion: {
      findOneBy: vi
        .fn()
        .mockImplementation(({ id }: { id?: string }) =>
          Promise.resolve({ id: id ?? "version", siteId: site.id }),
        ),
    },
    PublishingSite: {
      findOneBy: vi.fn().mockResolvedValue({ liveVersionId: "live" }),
    },
    FileReference: {
      find: vi
        .fn()
        .mockResolvedValue([
          { path: "Gallery/index.html" },
          { path: "Gallery" },
          { path: "package.zip" },
        ]),
      findBy: vi.fn().mockResolvedValue([
        { path: "Gallery/index.html", blobId: "index" },
        { path: "Gallery", blobId: "exact" },
        { path: "package.zip", blobId: "attachment" },
      ]),
    },
    VerifiedBlob: { findOneBy: vi.fn().mockResolvedValue({ sha256 }) },
  };
  const manager = {
    getRepository: ({ options }: { options: { name: keyof typeof reads } }) =>
      reads[options.name],
  };
  const database = {
    transaction: async (action: (input: typeof manager) => unknown) =>
      action(manager),
  };
  const admit = vi
    .fn<NonNullable<Parameters<typeof createDraftDelivery>[2]>>()
    .mockResolvedValue({ status: "admitted", transferId: null });
  const resolve = createDraftDelivery(
    database as unknown as Parameters<typeof createDraftDelivery>[0],
    "codomain.test",
    admit,
  );

  await expect(resolve(host, "/Gallery?ignored=1")).resolves.toEqual({
    path: `/${site.accountId}/${sha256}`,
    type: "application/octet-stream",
    disposition: "inline",
  });
  expect(reads.VerifiedBlob.findOneBy).toHaveBeenLastCalledWith({
    accountId: site.accountId,
    id: "exact",
  });
  expect(reads.DraftLink.findOneBy).toHaveBeenLastCalledWith({
    activeSiteId: site.id,
    draftId: draft.id,
    generation: site.linkGeneration,
  });
  await expect(resolve(host, "/Gallery/")).resolves.toMatchObject({
    type: "text/html; charset=utf-8",
  });
  expect(admit).toHaveBeenLastCalledWith(
    manager,
    {
      accountId: site.accountId,
      siteId: site.id,
      surface: "draft",
    },
    expect.any(Date),
    true,
  );
  admit.mockResolvedValueOnce({ status: "exhausted" });
  await expect(resolve(host, "/Gallery/")).resolves.toEqual({
    kind: "unavailable",
  });
  admit.mockClear();
  reads.DraftLink.findOneBy.mockResolvedValueOnce(null);
  await expect(resolve(host, "/Gallery/")).resolves.toBeUndefined();
  expect(admit).not.toHaveBeenCalled();
  admit.mockResolvedValueOnce({ status: "admitted", transferId: "admission" });
  await expect(resolve(host, "/Gallery/")).resolves.toMatchObject({
    transferId: "admission",
  });
  const previewHost = host.replace("draft-", "pr-");
  const liveHost = "portfolio.codomain.test";
  await expect(resolve(liveHost, "/Gallery/")).resolves.toMatchObject({
    cache: "no-cache",
  });
  await expect(resolve(liveHost, "/sitemap.xml")).resolves.toMatchObject({
    kind: "managed",
    type: "application/xml; charset=utf-8",
    body: expect.stringContaining("http://portfolio.codomain.test/Gallery/"),
  });
  await expect(resolve(liveHost, "/robots.txt")).resolves.toMatchObject({
    kind: "managed",
    body: expect.stringContaining(
      "Sitemap: http://portfolio.codomain.test/sitemap.xml",
    ),
  });
  reads.Site.findOne.mockResolvedValueOnce({ ...site, liveIndexing: false });
  await expect(resolve(liveHost, "/%72obots.txt")).resolves.toMatchObject({
    kind: "managed",
    noIndex: true,
    body: "User-agent: *\nDisallow: /\n",
  });
  reads.Site.findOne.mockResolvedValueOnce({ ...site, liveIndexing: false });
  await expect(resolve(liveHost, "/sitemap.xml")).resolves.toEqual({
    kind: "indexing-disabled",
  });
  reads.Site.findOne.mockResolvedValueOnce({ ...site, liveIndexing: false });
  await expect(resolve(liveHost, "/Gallery/")).resolves.toMatchObject({
    noIndex: true,
  });
  reads.SiteVersion.findOneBy.mockResolvedValueOnce({
    id: "live",
    siteId: site.id,
    settings: { redirects: [{ from: "/old", to: "/Gallery/", status: 301 }] },
  });
  await expect(resolve(liveHost, "/old?q=1")).resolves.toMatchObject({
    kind: "redirect",
    status: 301,
    location: "/Gallery/",
    cache: "no-cache",
  });
  reads.SiteVersion.findOneBy.mockResolvedValueOnce({
    id: "live",
    siteId: "other",
  });
  await expect(resolve(liveHost, "/Gallery/")).resolves.toBeUndefined();
  await expect(resolve(liveHost, "/Gallery/")).resolves.toBeDefined();
  expect(reads.FileReference.findBy).toHaveBeenLastCalledWith(
    expect.objectContaining({ snapshotId: "live" }),
  );
  reads.PublishingSite.findOneBy.mockResolvedValueOnce({ liveVersionId: null });
  await expect(resolve(liveHost, "/Gallery/")).resolves.toBeUndefined();
  reads.Site.findOne.mockResolvedValueOnce({ ...site, state: "offline" });
  await expect(resolve(liveHost, "/Gallery/")).resolves.toBeUndefined();
  await expect(
    resolve("other.example.test", "/Gallery/"),
  ).resolves.toBeUndefined();
  await expect(resolve(previewHost, "/Gallery/")).resolves.toMatchObject({
    cache: "no-cache",
    type: "text/html; charset=utf-8",
  });
  expect(reads.FileReference.findBy).toHaveBeenLastCalledWith(
    expect.objectContaining({ snapshotId: "version" }),
  );
  reads.SiteVersion.findOneBy.mockResolvedValueOnce(null);
  await expect(resolve(previewHost, "/Gallery/")).resolves.toBeUndefined();
  const verified = { verifiedAt: new Date(), deletionDueAt: null };
  const restricted = { ...site, suspendedAt: new Date() };
  reads.FileReference.findBy.mockClear();
  admit.mockClear();
  for (const address of [liveHost, host, previewHost]) {
    reads.Site.findOne.mockResolvedValueOnce(restricted);
    await expect(resolve(address, "/Gallery/")).resolves.toEqual({
      kind: "unavailable",
    });
  }
  reads.Site.findOne.mockResolvedValueOnce({ ...restricted, state: "offline" });
  await expect(resolve(liveHost, "/")).resolves.toBeUndefined();
  reads.PasswordAccount.findOne.mockResolvedValueOnce({
    ...verified,
    suspendedAt: new Date(),
  });
  reads.DraftLink.findOneBy.mockResolvedValueOnce(null);
  await expect(resolve(host, "/")).resolves.toBeUndefined();
  reads.Site.findOne.mockResolvedValueOnce(restricted);
  reads.SiteVersion.findOneBy.mockResolvedValueOnce(null);
  await expect(resolve(previewHost, "/")).resolves.toBeUndefined();
  for (const address of [liveHost, host, previewHost]) {
    reads.PasswordAccount.findOne.mockResolvedValueOnce({
      ...verified,
      deletionDueAt: new Date(),
    });
    reads.Site.findOne.mockResolvedValueOnce({
      ...site,
      state: "offline",
      onlineBeforeOwnerDeletion: true,
    });
    await expect(resolve(address, "/")).resolves.toEqual(
      address === liveHost ? { kind: "unavailable" } : undefined,
    );
  }
  expect(reads.FileReference.findBy).not.toHaveBeenCalled();
  expect(admit).not.toHaveBeenCalled();
  await expect(resolve(host, "/package.zip")).resolves.toMatchObject({
    disposition: 'attachment; filename="package.zip"',
  });
  await expect(resolve(host, "/gallery")).resolves.toBeUndefined();
  reads.VerifiedBlob.findOneBy.mockResolvedValueOnce({ sha256: "invalid" });
  await expect(resolve(host, "/Gallery/")).resolves.toBeUndefined();

  reads.FileReference.findBy.mockClear();
  reads.PasswordAccount.findOne.mockResolvedValueOnce({ verifiedAt: null });
  await expect(resolve(host, "/Gallery/")).resolves.toBeUndefined();
  reads.HostnameClaim.findOneByOrFail.mockResolvedValueOnce({
    ...address,
    label: "renamed",
  });
  await expect(resolve(host, "/Gallery/")).resolves.toBeUndefined();
  reads.SiteDraft.findOneBy.mockResolvedValueOnce({ ...draft, revision: 0 });
  await expect(resolve(host, "/Gallery/")).resolves.toBeUndefined();
  reads.DraftLink.findOneBy.mockResolvedValueOnce(null);
  await expect(resolve(host, "/Gallery/")).resolves.toBeUndefined();
  await expect(
    resolve(host.replace(token, "f".repeat(48)), "/Gallery/"),
  ).resolves.toBeUndefined();
  await expect(resolve(host, "/.%2e")).resolves.toBeUndefined();
  expect(reads.FileReference.findBy).not.toHaveBeenCalled();
});

it("retains a revoked capability while issuing exactly one replacement for the new generation", async () => {
  const siteId = crypto.randomUUID();
  const draftId = crypto.randomUUID();
  const insert = vi.fn();
  const update = vi.fn().mockResolvedValue({ affected: 1 });
  const findOneBy = vi.fn();
  const manager = { getRepository: () => ({ findOneBy, insert, update }) };
  const fixture = manager as unknown as Parameters<typeof ensureDraftLink>[0];

  const first = await ensureDraftLink(fixture, siteId, draftId, 1);
  expect(first).toMatch(/^[a-f0-9]{48}$/);
  findOneBy.mockResolvedValueOnce({ token: first });
  await expect(ensureDraftLink(fixture, siteId, draftId, 1)).resolves.toBe(
    first,
  );
  expect(insert).toHaveBeenCalledTimes(1);

  findOneBy.mockResolvedValueOnce({ token: first, draftId });
  await rotateDraftLink(fixture, siteId, 2);
  expect(update).toHaveBeenLastCalledWith(
    { activeSiteId: siteId },
    { activeSiteId: null },
  );
  expect(insert).toHaveBeenLastCalledWith({
    token: expect.not.stringMatching(first),
    activeSiteId: siteId,
    draftId,
    generation: 2,
  });
  await expect(revokeDraftLink(fixture, siteId)).resolves.toBe(true);
  update.mockResolvedValueOnce({ affected: 0 });
  await expect(revokeDraftLink(fixture, siteId)).resolves.toBe(false);
  await rotateDraftLink(fixture, siteId, 3);
  expect(insert).toHaveBeenCalledTimes(2);
});

it("preserves retired capabilities if asked to roll back the publishing schema", async () => {
  const exists = vi
    .fn()
    .mockResolvedValueOnce(true)
    .mockResolvedValueOnce(false);
  const createTable = vi.fn();
  const dropTable = vi.fn();
  const migration = new DraftLinks1765756806600();
  const runner = {
    manager: { getRepository: () => ({ exists }) },
    createTable,
    dropTable,
  } as unknown as Parameters<typeof migration.up>[0];
  await migration.up(runner);
  expect(createTable).toHaveBeenCalledWith(
    expect.objectContaining({ name: "publishing_draft_link" }),
  );
  await expect(migration.down(runner)).rejects.toThrow("Refusing to discard");
  expect(dropTable).not.toHaveBeenCalled();
  await migration.down(runner);
  expect(dropTable).toHaveBeenCalledWith("publishing_draft_link");
});

it("returns only internal delivery metadata for an authorized reference and a uniform denial for everything else", async () => {
  const delivery = vi.fn().mockResolvedValueOnce({
    path: "/reference",
    type: "text/plain",
    disposition: "inline",
  });
  const controller = new DraftDeliveryController({
    draftDelivery: delivery,
  } as unknown as ConstructorParameters<typeof DraftDeliveryController>[0]);
  const response = {
    statusCode: 0,
    setHeader: vi.fn(),
    writeHead: vi.fn(),
    end: vi.fn(),
  };
  const fixture = response as unknown as Parameters<
    typeof controller.resolve
  >[2];
  await controller.resolve("draft-host", "/", fixture);
  expect(response.statusCode).toBe(204);
  expect(response.setHeader).toHaveBeenCalledWith(
    "X-Codomain-Draft-File",
    "/reference",
  );
  await controller.resolve("draft-host", "/unknown", fixture);
  expect(response.statusCode).toBe(404);
  expect(response.end).toHaveBeenLastCalledWith("Not found\n");
  delivery.mockResolvedValueOnce({ kind: "unavailable" });
  await controller.resolve("draft-host", "/", fixture, undefined, "tr");
  expect(response.writeHead).toHaveBeenCalledWith(
    503,
    expect.objectContaining({
      "cache-control": "no-store",
      "content-language": "tr",
    }),
  );
  expect(response.end).toHaveBeenLastCalledWith(
    "Site geçici olarak kullanılamıyor\n",
  );
  await controller.resolve(["spoof"], "/", fixture);
  expect(response.statusCode).toBe(404);
  expect(delivery).toHaveBeenCalledTimes(3);
  delivery.mockResolvedValueOnce({
    kind: "redirect",
    status: 302,
    location: "/new",
    cache: "no-store",
    noIndex: true,
  });
  await controller.resolve("draft-host", "/old", fixture, "1");
  expect(delivery).toHaveBeenLastCalledWith("draft-host", "/old", true);
  expect(response.statusCode).toBe(302);
  expect(response.setHeader).toHaveBeenCalledWith("Location", "/new");
  expect(response.setHeader).toHaveBeenCalledWith(
    "X-Robots-Tag",
    "noindex, nofollow",
  );
  delivery.mockResolvedValueOnce({
    kind: "managed",
    type: "text/plain",
    body: "Generated robots",
    noIndex: true,
  });
  await controller.resolve("live-host", "/robots.txt", fixture);
  expect(response.statusCode).toBe(200);
  expect(response.end).toHaveBeenLastCalledWith("Generated robots");
  delivery.mockResolvedValueOnce({ kind: "indexing-disabled" });
  await controller.resolve("live-host", "/sitemap.xml", fixture);
  expect(response.statusCode).toBe(404);
  delivery.mockResolvedValueOnce({
    path: "/reference",
    type: "text/html",
    disposition: "inline",
    status: 404,
    live: true,
    noIndex: true,
  });
  await controller.resolve("live-host", "/missing", fixture);
  expect(response.statusCode).toBe(204);
  expect(response.setHeader).toHaveBeenCalledWith(
    "X-Codomain-Draft-Status",
    "404",
  );
  expect(response.setHeader).toHaveBeenCalledWith("X-Codomain-Draft-Live", "1");
  expect(response.setHeader).toHaveBeenCalledWith(
    "X-Codomain-Draft-Robots",
    "noindex, nofollow",
  );
});

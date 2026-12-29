import { mcpSiteTools } from "@codomain/contracts/mcp-sites";
import { expect, it } from "vitest";
import { GET } from "./route";

it("serves a public guide that covers the journey with tools that exist", async () => {
  const response = GET();
  expect(response.headers.get("content-type")).toBe(
    "text/markdown; charset=utf-8",
  );
  const guide = await response.text();
  const tools = new Set(
    [...guide.matchAll(/`([a-z]+(?:_[a-z]+)+)`/g)].map(([, name]) => name),
  );
  expect(Object.keys(mcpSiteTools)).toEqual(expect.arrayContaining([...tools]));
  expect([...tools]).toEqual(
    expect.arrayContaining([
      "sites_list",
      "draft_read",
      "draft_lease_acquire",
      "upload_preflight",
      "upload_commit",
      "operation_status",
      "version_capture",
      "version_publish",
      "draft_lease_release",
    ]),
  );
  expect(guide).toContain("/mcp/upload/{siteId}/{uploadId}/{sha256}");
  expect(guide).toContain("application/octet-stream");
  expect(guide).not.toContain("cdm_");
});

it("explains result nesting and the new draft that follows a capture", async () => {
  const guide = await GET().text();
  expect(guide).toContain('{"operationId":"...","result":{"status":"..."}}');
  expect(guide).toMatch(/capture.*replaces the draft.*new `draftId`/i);
  expect(guide).toContain("`no-link`");
});

it("says how to get a link when a capture returns none", async () => {
  const guide = await GET().text();
  expect(guide).toMatch(/`previewUrl` is `null`.*`preview_link_issue`/);
});

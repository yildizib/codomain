import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";

// Completes the /mcp.md journey as a scripted MCP client for one seeded account.
// client-trial.ts checks every stage in a separate browser. Run it with
// NODE_EXTRA_CA_CERTS set to the trial's root.crt.
const directory = process.env.CODOMAIN_TRIAL_DIRECTORY;
const name = process.argv[2];
if (!directory || !name)
  throw new Error(
    "Usage: CODOMAIN_TRIAL_DIRECTORY=... NODE_EXTRA_CA_CERTS=.../root.crt client-journey.ts CLIENT",
  );

type Fields = Record<string, unknown>;
const trial = JSON.parse(
  readFileSync(join(directory, `${name}.json`), "utf8"),
) as { endpoint: string; observerToken: string; hostname: string };
const authorization = { Authorization: `Bearer ${trial.observerToken}` };
// The dependency is pinned to an exact version, and the package hides its own manifest.
const manifest = JSON.parse(readFileSync("package.json", "utf8")) as {
  devDependencies: Record<string, string>;
};
const sdkVersion = manifest.devDependencies["@modelcontextprotocol/sdk"];
assert.ok(sdkVersion, "The scripted client has no recorded version.");
const steps: { step: string; result: string }[] = [];
// Only names and statuses are recorded: no token, private link or identifier.
function record(step: string, result: string) {
  steps.push({ step, result });
  console.log(`${step}: ${result}`);
}

const client = new Client({ name: "codomain-journey", version: "1.0.0" });
const transport = new StreamableHTTPClientTransport(new URL(trial.endpoint), {
  requestInit: { headers: authorization },
});

async function tool(name: string, args: Fields): Promise<Fields> {
  const answer = await client.callTool({ name, arguments: args });
  const content = answer.content as { type: string; text?: string }[];
  const text = content.find((item) => item.text?.trim().startsWith("{"))?.text;
  assert.ok(!answer.isError && text, `${name} failed.`);
  return JSON.parse(text) as Fields;
}

function field(value: Fields, key: string): string {
  const found = value[key];
  assert.ok(typeof found === "string", `The answer has no ${key}.`);
  return found;
}

function stage(expected: string) {
  execFileSync(
    process.execPath,
    ["scripts/client-trial.ts", "check", name!, expected],
    { stdio: ["ignore", "ignore", "pipe"] },
  );
  record(`browser check: ${expected}`, "passed");
}

await client.connect(transport);
let completed = false;
try {
  const { tools } = await client.listTools();
  record("tools/list", `${tools.length} tools`);

  const listed = await tool("sites_list", { name: "Atlas" });
  const sites = listed.sites as Fields[];
  assert.equal(sites.length, 1, "Expected exactly one site with this name.");
  const siteId = field(sites[0]!, "siteId");
  record("sites_list", "found the site by name");

  const change = async (name: string, args: Fields, expected: string) => {
    const answer = await tool(name, {
      siteId,
      idempotencyKey: randomUUID(),
      ...args,
    });
    const result = (answer.result ?? {}) as Fields;
    assert.equal(result.status, expected, `${name} answered unexpectedly.`);
    record(name, expected);
    return { operationId: answer.operationId, result };
  };

  async function edit() {
    const draft = await tool("draft_read", { siteId });
    const { draftId, revision } = draft;
    const { result } = await change(
      "draft_lease_acquire",
      { draftId, revision },
      "acquired",
    );
    return {
      draftId,
      revision: Number(revision),
      leaseId: result.leaseId,
      workSessionId: result.workSessionId,
    };
  }

  async function upload(guard: Awaited<ReturnType<typeof edit>>, text: string) {
    const bytes = Buffer.from(
      `<!doctype html><html lang="en"><title>Atlas ${text}</title><h1>Atlas ${text}</h1></html>`,
    );
    const sha256 = createHash("sha256").update(bytes).digest("hex");
    const { result } = await change(
      "upload_preflight",
      { ...guard, files: [{ path: "index.html", size: bytes.length, sha256 }] },
      "admitted",
    );
    const uploadId = field(result, "uploadId");
    const sent = await fetch(
      new URL(`/mcp/upload/${siteId}/${uploadId}/${sha256}`, trial.endpoint),
      {
        method: "PUT",
        headers: {
          ...authorization,
          "Content-Type": "application/octet-stream",
        },
        body: bytes,
      },
    );
    assert.ok(sent.ok, `The upload answered ${sent.status}.`);
    record("PUT file", String(sent.status));
    const committed = await tool("upload_commit", {
      siteId,
      idempotencyKey: randomUUID(),
      uploadId,
    });
    for (let attempt = 0; ; attempt++) {
      const { status } = await tool("operation_status", {
        operationId: committed.operationId,
      });
      if (status === "completed") break;
      assert.ok(status !== "failed" && attempt < 90, "The upload failed.");
      await delay(1000);
    }
    record("upload_commit", "completed");
    return { ...guard, revision: guard.revision + 1 };
  }

  const first = await change(
    "version_capture",
    { ...(await upload(await edit(), "one")), description: "First" },
    "captured",
  );
  const versionId = field(first.result, "versionId");
  stage("captured");

  const guard = await upload(await edit(), "two");
  stage("edited");
  assert.throws(
    () => stage("published"),
    /The first version is not live\./,
    "The browser check accepted a site that is not published.",
  );
  record("browser check before publication", "refused as expected");

  await change("version_publish", { versionId }, "published");
  stage("published");
  await change(
    "draft_publish",
    { ...guard, description: "Second" },
    "published",
  );
  stage("updated");
  await change("version_publish", { versionId }, "published");
  stage("rolled-back");
  const open = await edit();
  await change("draft_lease_release", open, "released");
  completed = true;
} finally {
  writeFileSync(
    join(directory, `${name}-journey.json`),
    `${JSON.stringify(
      {
        completed,
        client: `@modelcontextprotocol/sdk ${sdkVersion}`,
        node: process.version,
        protocol: transport.protocolVersion,
        server: client.getServerVersion(),
        environment: JSON.parse(
          readFileSync(join(directory, "environment.json"), "utf8"),
        ) as unknown,
        steps,
      },
      null,
      2,
    )}\n`,
    { mode: 0o600 },
  );
  await client.close();
}

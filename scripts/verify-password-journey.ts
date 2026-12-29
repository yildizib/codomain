import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { request as httpRequest } from "node:http";
import { request as httpsRequest } from "node:https";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";

const origin = process.env.CODOMAIN_PANEL_ORIGIN;
if (
  !process.env.CODOMAIN_VERIFICATION_RUN ||
  !origin?.startsWith("http://localhost:")
) {
  throw new Error("Run this check against disposable Compose services.");
}

const email = `${randomUUID()}@example.test`;
const password = "Fixture123";
const newPassword = "Renewed456";
const anonymous = { Origin: origin, "Accept-Language": "tr" };

function request(
  path: string,
  body?: object,
  headers: Record<string, string> = {},
) {
  return fetch(`${origin}/api/v1/${path}`, {
    headers: {
      ...anonymous,
      ...headers,
      ...(body ? { "Content-Type": "application/json" } : {}),
    },
    method: body ? "POST" : "GET",
    body: body ? JSON.stringify(body) : null,
    signal: AbortSignal.timeout(10_000),
  });
}

async function mailLink(
  purpose: string,
  previous?: string,
  recipient = email,
): Promise<string> {
  for (let attempt = 0; attempt < 50; attempt++) {
    const search = await fetch(
      `${origin}/development/mail/api/v1/search?query=${encodeURIComponent(`to:${recipient}`)}`,
      { signal: AbortSignal.timeout(3_000) },
    );
    assert.equal(search.status, 200);
    const { messages } = (await search.json()) as {
      messages: { ID: string }[];
    };
    for (const { ID } of messages ?? []) {
      const result = await fetch(
        `${origin}/development/mail/api/v1/message/${encodeURIComponent(ID)}`,
        {
          signal: AbortSignal.timeout(3_000),
        },
      );
      assert.equal(result.status, 200);
      const { Text, Subject } = (await result.json()) as {
        Text: string;
        Subject: string;
      };
      const url = Text.match(/https?:\/\/\S+/)?.[0];
      if (!url) continue;
      const link = new URL(url);
      assert.equal(link.origin, origin);
      assert.equal(link.pathname, "/account");
      const fragment = new URLSearchParams(link.hash.slice(1));
      if (fragment.get("action") !== purpose) continue;
      assert.match(Subject, /[ğşı]/i);
      const token = fragment.get("token");
      if (token && token !== previous) return token;
    }
    await delay(200);
  }
  throw new Error("Expected localized account link was not delivered.");
}

async function privacyMail(
  subject: string,
  instruction: string,
  recipient = email,
) {
  for (let attempt = 0; attempt < 50; attempt++) {
    const search = await fetch(
      `${origin}/development/mail/api/v1/search?query=${encodeURIComponent(`to:${recipient}`)}`,
      { signal: AbortSignal.timeout(3_000) },
    );
    assert.equal(search.status, 200);
    const { messages } = (await search.json()) as {
      messages: { ID: string; Subject: string }[];
    };
    for (const { ID, Subject } of messages ?? []) {
      if (Subject !== subject) continue;
      const response = await fetch(
        `${origin}/development/mail/api/v1/message/${encodeURIComponent(ID)}`,
        { signal: AbortSignal.timeout(3_000) },
      );
      assert.equal(response.status, 200);
      const { Text } = (await response.json()) as { Text: string };
      if (Text.includes(instruction)) return Text;
    }
    await delay(200);
  }
  throw new Error("The localized privacy email was not delivered.");
}

async function privacyCode(action: "schedule" | "cancel" | "export") {
  const instruction = {
    schedule: "hesap silme işlemini başlatmak",
    cancel: "hesap silme işlemini iptal etmek",
    export: "verilerinizin dışa aktarılmasını istemek",
  }[action];
  const message = await privacyMail(
    "Codomain gizlilik işlemi kodu",
    instruction,
  );
  const code = message.match(/\b[0-9]{6}\b/)?.[0];
  assert.ok(code);
  return code;
}

async function login(credential: string, verified: boolean, address = email) {
  const response = await request("account/login", {
    email: address,
    password: credential,
  });
  assert.equal(response.status, 200);
  const cookie =
    response.headers
      .getSetCookie()
      .find((value) => value.startsWith("__Host-codomain-session=")) ?? "";
  assert.match(
    cookie,
    /^__Host-codomain-session=[A-Za-z0-9_-]+; Path=\/; Secure; HttpOnly; SameSite=Lax; Max-Age=86400$/,
  );
  const session = (await response.json()) as {
    verified: boolean;
    csrfToken: string;
  };
  assert.equal(session.verified, verified);
  return {
    Cookie: cookie.split(";")[0] ?? "",
    "X-CSRF-Token": session.csrfToken,
  };
}

async function mcp(
  method: "initialize" | "tools/list" | "tools/call",
  authorization?: string,
  cookie?: string,
  tool?: { name: string; arguments: object },
  dropResponse = false,
) {
  const { CODOMAIN_MCP_ORIGIN: endpoint, CODOMAIN_MCP_CA: ca } = process.env;
  assert.ok(endpoint?.startsWith("https://localhost:") && ca);
  const payload = JSON.stringify({
    jsonrpc: "2.0",
    id: 1,
    method,
    ...(method === "initialize"
      ? {
          params: {
            protocolVersion: "2025-11-25",
            capabilities: {},
            clientInfo: { name: "fixture", version: "1" },
          },
        }
      : tool
        ? { params: tool }
        : {}),
  });
  const url = new URL("/mcp", endpoint);
  return new Promise<{
    status: number | undefined;
    body: string;
    retryAfter: string | undefined;
  }>((resolve, reject) => {
    const session = httpsRequest(
      url,
      {
        ca,
        method: "POST",
        headers: {
          Accept: "application/json, text/event-stream",
          "Content-Type": "application/json",
          "Content-Length": Buffer.byteLength(payload),
          ...(authorization ? { Authorization: authorization } : {}),
          ...(cookie ? { Cookie: cookie } : {}),
        },
        signal: AbortSignal.timeout(10_000),
      },
      (response) => {
        if (dropResponse) {
          resolve({
            status: response.statusCode,
            body: "",
            retryAfter: response.headers["retry-after"],
          });
          response.destroy();
          return;
        }
        let body = "";
        response.setEncoding("utf8");
        response.on("data", (chunk: string) => {
          body += chunk;
        });
        response.on("end", () =>
          resolve({
            status: response.statusCode,
            body,
            retryAfter: response.headers["retry-after"],
          }),
        );
        response.on("error", reject);
      },
    );
    session.on("error", reject);
    session.end(payload);
  });
}

async function stream(headers: Record<string, string>) {
  const response = await request("events", undefined, headers);
  assert.equal(response.status, 200);
  assert.match(
    response.headers.get("content-type") ?? "",
    /text\/event-stream/,
  );
  assert.ok(response.body);
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let event = "";
  while (!event.includes("\n\n")) {
    const chunk = await reader.read();
    assert.equal(chunk.done, false);
    event += decoder
      .decode(chunk.value, { stream: true })
      .replaceAll("\r\n", "\n");
  }
  assert.match(event, /event: refresh/);
  return reader;
}

const policies = (await (await request("account/policies")).json()) as {
  terms: string;
  privacy: string;
};
const registration = { email, password, language: "tr", policies };
assert.equal(
  (
    await request("account/register", registration, {
      Origin: "https://other.example",
    })
  ).status,
  403,
);
assert.equal((await request("account/register", registration)).status, 200);
const original = await mailLink("verify-email");
const pending = await login(password, false);
assert.equal((await request("events", undefined, pending)).status, 401);
assert.equal(
  (await request("account/verification/resend", { email })).status,
  200,
);
const replacement = await mailLink("verify-email", original);
assert.equal(
  (await request("account/verification/consume", { token: original })).status,
  400,
);
assert.equal(
  (await request("account/verification/consume", { token: replacement }))
    .status,
  200,
);
assert.equal(
  (await request("account/verification/consume", { token: replacement }))
    .status,
  400,
);

const active = await login(password, true);
const logoutStream = await stream(active);
assert.equal(
  (await request("account/logout", {}, { Cookie: active.Cookie })).status,
  403,
);
assert.equal((await request("account/logout", {}, active)).status, 200);
assert.equal((await logoutStream.read()).done, true);
assert.equal((await request("account/session", undefined, active)).status, 401);

const independent = await login(password, true);
const mcpPath = "account/mcp-credentials";
const issuance = { action: "issue", name: "Transport fixture" };
const mcpRequestHeaders = { ...independent, "Idempotency-Key": randomUUID() };
const issuedResponse = await request(mcpPath, issuance, mcpRequestHeaders);
assert.equal(issuedResponse.status, 200);
assert.equal(issuedResponse.headers.get("cache-control"), "no-store");
const issued = (await issuedResponse.json()) as {
  status: string;
  secret?: string;
  credential: { id: string };
};
assert.equal(issued.status, "issued");
assert.ok(issued.secret && /^cdm_[A-Za-z0-9_-]{43}$/.test(issued.secret));
const authorization = `Bearer ${issued.secret}`;
const replay = await request(mcpPath, issuance, mcpRequestHeaders);
assert.equal(replay.status, 200);
const replayBody = (await replay.json()) as { status: string; secret?: string };
assert.equal(replayBody.status, "issued");
assert.equal(replayBody.secret, undefined);
assert.equal(
  (
    await request(
      mcpPath,
      { ...issuance, name: "Conflicting name" },
      mcpRequestHeaders,
    )
  ).status,
  409,
);
assert.equal(
  (await mcp("initialize", undefined, independent.Cookie)).status,
  401,
);
const plaintext = await fetch(`${origin}/mcp`, {
  method: "POST",
  headers: { "X-Forwarded-Proto": "https" },
});
assert.equal(plaintext.status, 403);
const initialized = await mcp("initialize", authorization);
assert.equal(initialized.status, 200);
assert.match(initialized.body, /"name":"Codomain"/);
const tools = await mcp("tools/list", authorization);
assert.equal(tools.status, 200);
assert.match(tools.body, /"name":"site_create"/);
assert.match(tools.body, /"name":"usage_report"/);
assert.doesNotMatch(tools.body, /site_(?:restore|purge)/);
const callTool = (name: string, args: object, credential = authorization) =>
  mcp("tools/call", credential, undefined, { name, arguments: args });
function toolResult(response: Awaited<ReturnType<typeof callTool>>) {
  assert.equal(response.status, 200);
  const { result } = JSON.parse(response.body) as {
    result: { content: { text: string }[] };
  };
  assert.ok(result.content[0]);
  return JSON.parse(result.content[0].text) as {
    status?: string;
    operationId?: string;
    progress?: number;
    draftId?: string;
    revision?: number;
    result?: {
      status: string;
      siteId?: string;
      draftId?: string;
      leaseId?: string;
      workSessionId?: string;
      uploadId?: string;
      missing?: unknown[];
      violations?: unknown[];
      draftUrl?: string | null;
      previewUrl?: string | null;
      versionId?: string;
      number?: number;
    };
    sites?: { siteId: string; name: string }[];
  };
}
const siteCommand = {
  name: "MCP Atlas",
  label: "mcp-atlas",
  idempotencyKey: randomUUID(),
};
assert.equal(
  (
    await mcp(
      "tools/call",
      authorization,
      undefined,
      { name: "site_create", arguments: siteCommand },
      true,
    )
  ).status,
  200,
);
const parallel = await Promise.all([
  callTool("site_create", siteCommand),
  callTool("site_create", siteCommand),
]);
const created = toolResult(parallel[0]!);
assert.deepEqual(toolResult(parallel[1]!), created);
assert.equal(created.result?.status, "created");
const { operationId } = created;
const siteId = created.result?.siteId;
assert.ok(operationId && siteId);
assert.equal(
  toolResult(
    await callTool("site_create", { ...siteCommand, label: "conflict" }),
  ).status,
  "conflict",
);
const discovered = toolResult(
  await callTool("sites_list", { name: "mcp atlas" }),
);
assert.deepEqual(
  discovered.sites?.map(({ siteId: id, name }) => ({ id, name })),
  [{ id: siteId, name: "MCP Atlas" }],
);
const status = toolResult(await callTool("operation_status", { operationId }));
assert.equal(status.status, "completed");
assert.equal(status.progress, 100);
const panelOperations = await request(
  "account/mcp-operations",
  undefined,
  independent,
);
assert.equal(panelOperations.status, 200);
assert.ok(
  (
    (await panelOperations.json()) as {
      operationId: string;
      progress: number;
    }[]
  ).some((item) => item.operationId === operationId && item.progress === 100),
);
const independentCredential = (await (
  await request(
    mcpPath,
    { ...issuance, name: "Independent token" },
    {
      ...independent,
      "Idempotency-Key": randomUUID(),
    },
  )
).json()) as { secret?: string };
assert.ok(independentCredential.secret);
assert.equal(
  toolResult(
    await callTool(
      "operation_status",
      { operationId },
      `Bearer ${independentCredential.secret}`,
    ),
  ).status,
  "not-found",
);
assert.equal(
  toolResult(await callTool("operation_cancel", { operationId })).status,
  "not-cancellable",
);
assert.equal(
  toolResult(await callTool("site_purge", { siteId })).status,
  "not-found",
);
const draft = toolResult(await callTool("draft_read", { siteId }));
assert.ok(draft.draftId && draft.revision === 0);
const acquire = {
  siteId,
  draftId: draft.draftId,
  revision: draft.revision,
  idempotencyKey: randomUUID(),
};
const contenders = await Promise.all([
  callTool("draft_lease_acquire", acquire),
  callTool("draft_lease_acquire", { ...acquire, idempotencyKey: randomUUID() }),
]);
const acquired = contenders
  .map(toolResult)
  .find((result) => result.result?.status === "acquired");
assert.equal(
  contenders
    .map(toolResult)
    .filter((result) => result.result?.status === "busy").length,
  1,
);
const lease = acquired?.result;
assert.ok(lease?.leaseId && lease.workSessionId);
const guard = {
  draftId: draft.draftId,
  revision: draft.revision,
  leaseId: lease.leaseId,
  workSessionId: lease.workSessionId,
};
const invalidManifest = toolResult(
  await callTool("upload_preflight", {
    siteId,
    ...guard,
    idempotencyKey: randomUUID(),
    files: [{ path: "../file.exe", size: -1, sha256: "invalid" }],
  }),
);
assert.equal(invalidManifest.result?.status, "invalid-manifest");
assert.equal(invalidManifest.result?.violations?.length, 3);
const uploadedFile = { path: "index.html", size: 20, sha256: "a".repeat(64) };
const preflight = {
  siteId,
  ...guard,
  idempotencyKey: randomUUID(),
  files: [uploadedFile],
};
const admitted = toolResult(await callTool("upload_preflight", preflight));
assert.equal(admitted.result?.status, "admitted");
assert.ok(admitted.result?.uploadId);
assert.deepEqual(admitted.result.missing, [uploadedFile]);
assert.deepEqual(
  toolResult(await callTool("upload_preflight", preflight)),
  admitted,
);
assert.equal(
  toolResult(
    await callTool("upload_preflight", {
      ...preflight,
      files: [{ ...uploadedFile, size: 21 }],
    }),
  ).status,
  "conflict",
);
assert.equal(toolResult(await callTool("draft_read", { siteId })).revision, 0);
console.log(
  "PASS: TLS MCP upload preflight reports manifest errors, returns a stable reservation receipt, and preserves the draft",
);
async function putUpload(
  uploadId: string,
  sha256: string,
  bytes: Buffer,
  credential = authorization,
) {
  return new Promise<{ status: number | undefined; body: string }>(
    (resolve, reject) => {
      const target = new URL(
        `/mcp/upload/${siteId}/${uploadId}/${sha256}`,
        process.env.CODOMAIN_MCP_ORIGIN,
      );
      const connection = httpsRequest(
        target,
        {
          ca: process.env.CODOMAIN_MCP_CA,
          method: "PUT",
          signal: AbortSignal.timeout(8_000),
          headers: {
            Authorization: credential,
            "Content-Type": "application/octet-stream",
            "Content-Length": bytes.length,
          },
        },
        (response) => {
          let body = "";
          response.setEncoding("utf8");
          response.on("data", (chunk) => {
            body += chunk;
          });
          response.on("end", () =>
            resolve({ status: response.statusCode, body }),
          );
          response.on("error", reject);
        },
      );
      connection.on("error", reject);
      connection.end(bytes);
    },
  );
}

async function committedUpload(
  currentGuard: typeof guard,
  input: string,
  expected: "completed" | "failed",
  path = "index.html",
) {
  const bytes = Buffer.from(input);
  const file = {
    path,
    size: bytes.length,
    sha256: createHash("sha256").update(bytes).digest("hex"),
  };
  const result = toolResult(
    await callTool("upload_preflight", {
      siteId,
      ...currentGuard,
      files: [file],
      idempotencyKey: randomUUID(),
    }),
  );
  const uploadId = result.result?.uploadId;
  assert.ok(uploadId);
  assert.equal(
    (
      await putUpload(
        uploadId,
        file.sha256,
        bytes,
        `Bearer ${independentCredential.secret}`,
      )
    ).status,
    404,
  );
  assert.equal(
    (await putUpload(uploadId, file.sha256, Buffer.alloc(bytes.length, 0x78)))
      .status,
    422,
  );
  assert.equal((await putUpload(uploadId, file.sha256, bytes)).status, 200);
  const resumed = await callTool("upload_resume", { siteId, uploadId });
  assert.match(resumed.body, /"missing":\[\]/);
  const command = { siteId, uploadId, idempotencyKey: randomUUID() };
  const queued = toolResult(await callTool("upload_commit", command));
  assert.ok(queued.operationId);
  const replay = toolResult(await callTool("upload_commit", command));
  assert.equal(replay.operationId, queued.operationId);
  for (let attempt = 0; attempt < 30; attempt++) {
    const status = toolResult(
      await callTool("operation_status", { operationId: queued.operationId }),
    );
    if (status.status === "completed" || status.status === "failed") {
      assert.equal(status.status, expected);
      return status.result;
    }
    await delay(500);
  }
  throw new Error("Upload never reached a terminal state.");
}
const emptyShare = toolResult(
  await callTool("draft_share", {
    siteId,
    idempotencyKey: randomUUID(),
  }),
);
assert.equal(emptyShare.result?.status, "no-link");
assert.equal(
  toolResult(
    await callTool("version_capture", {
      siteId,
      ...guard,
      description: "Empty draft",
      idempotencyKey: randomUUID(),
    }),
  ).result?.status,
  "missing-index",
);
const cleanHtml = `<html><p>Clean fixture ${"content ".repeat(256)}</p></html>`;
const cleanUpload = await committedUpload(guard, cleanHtml, "completed");
assert.equal(cleanUpload?.status, "committed");
assert.ok(cleanUpload?.draftUrl);
const firstDraftUrl = new URL(cleanUpload.draftUrl);
assert.equal(firstDraftUrl.protocol, "http:");
const readDraftDelivery = (
  host: string,
  path = "/",
  headers: Record<string, string> = {},
) =>
  new Promise<Response>((resolve, reject) => {
    const connection = httpRequest(
      new URL(path, origin),
      {
        headers: { ...headers, Host: host },
        signal: AbortSignal.timeout(5_000),
      },
      async (response) => {
        try {
          const chunks: Buffer[] = [];
          for await (const chunk of response) chunks.push(chunk as Buffer);
          const headers = new Headers();
          for (const [name, value] of Object.entries(response.headers))
            if (typeof value === "string") headers.set(name, value);
          assert.ok(response.statusCode);
          resolve(
            new Response(
              [204, 304].includes(response.statusCode)
                ? null
                : Buffer.concat(chunks),
              {
                status: response.statusCode,
                headers,
              },
            ),
          );
        } catch (error) {
          reject(error);
        }
      },
    );
    connection.on("error", reject);
    connection.end();
  });
const firstDelivery = await readDraftDelivery(firstDraftUrl.hostname);
assert.equal(firstDelivery.status, 200);
assert.match(firstDelivery.headers.get("Content-Type") ?? "", /^text\/html/);
assert.equal(firstDelivery.headers.get("Cache-Control"), "no-store");
assert.equal(firstDelivery.headers.get("X-Robots-Tag"), "noindex, nofollow");
assert.equal(await firstDelivery.text(), cleanHtml);
const clean = toolResult(await callTool("draft_read", { siteId }));
assert.equal(clean.revision, 1);
assert.equal(
  (
    await committedUpload(
      { ...guard, revision: 1 },
      "codomain disposable scanner marker",
      "failed",
      "blocked.txt",
    )
  )?.status,
  "infected",
);
assert.equal(toolResult(await callTool("draft_read", { siteId })).revision, 1);
let alerts = new Set<string>();
for (let attempt = 0; attempt < 35 && alerts.size < 2; attempt++) {
  const inbox: Response = await fetch(
    `${origin}/development/mail/api/v1/messages`,
    {
      signal: AbortSignal.timeout(3_000),
    },
  );
  assert.equal(inbox.status, 200);
  const { messages } = (await inbox.json()) as {
    messages: { Subject: string }[];
  };
  alerts = new Set(
    messages
      .map(({ Subject }) => Subject)
      .filter(
        (subject) =>
          subject === "Codomain blocked an upload" ||
          subject === "Codomain yüklemeyi engelledi",
      ),
  );
  if (alerts.size < 2) await delay(300);
}
assert.equal(alerts.size, 2);
console.log(
  "PASS: TLS upload stages and resumes hash-verified files, commits clean content, and preserves its revision on ClamAV rejection with localized owner and administrator alerts",
);
const nestedHtml = "<html><p>Nested draft index</p></html>";
const nestedUpload = await committedUpload(
  { ...guard, revision: 1 },
  nestedHtml,
  "completed",
  "Gallery/index.html",
);
assert.equal(nestedUpload?.draftUrl, firstDraftUrl.origin);
for (const path of ["/Gallery", "/Gallery/", "/Gallery/index.html"]) {
  const nested = await readDraftDelivery(firstDraftUrl.hostname, path);
  assert.equal(nested.status, 200);
  assert.equal(await nested.text(), nestedHtml);
}
const wrongCase = await readDraftDelivery(firstDraftUrl.hostname, "/gallery");
const protectedResponse = await readDraftDelivery(
  firstDraftUrl.hostname,
  "/blocked.txt",
);
const unknownLink = await readDraftDelivery(
  firstDraftUrl.hostname.replace(/^draft-[^.]+/, `draft-${"f".repeat(48)}`),
  "/",
  {
    "X-Codomain-Draft-Host": firstDraftUrl.hostname,
    "X-Codomain-Draft-Uri": "/",
    "X-Codomain-Draft-File": "/index.html",
  },
);
for (const denied of [wrongCase, protectedResponse, unknownLink]) {
  assert.equal(denied.status, 404);
  assert.equal(denied.headers.get("Cache-Control"), "no-store");
  assert.equal(denied.headers.get("X-Robots-Tag"), "noindex, nofollow");
  assert.equal(await denied.text(), "Not found\n");
}
assert.equal(
  toolResult(
    await callTool("draft_link_revoke", {
      siteId,
      idempotencyKey: randomUUID(),
    }),
  ).result?.status,
  "revoked",
);
assert.equal((await readDraftDelivery(firstDraftUrl.hostname)).status, 404);
const sharedDraft = toolResult(
  await callTool("draft_share", {
    siteId,
    idempotencyKey: randomUUID(),
  }),
).result;
assert.equal(sharedDraft?.status, "shared");
assert.ok(sharedDraft?.draftUrl);
const sharedDraftUrl = new URL(sharedDraft.draftUrl);
assert.notEqual(sharedDraftUrl.hostname, firstDraftUrl.hostname);
assert.equal((await readDraftDelivery(firstDraftUrl.hostname)).status, 404);
assert.equal((await readDraftDelivery(sharedDraftUrl.hostname)).status, 200);
assert.equal(
  toolResult(
    await callTool(
      "draft_read",
      { siteId, guard },
      `Bearer ${independentCredential.secret}`,
    ),
  ).status,
  "not-found",
);
const draftLeasePath = `sites/${siteId}/draft-lease`;
const forceRelease = { leaseId: lease.leaseId, processing: "cancel" };
const releaseHeaders = { ...independent, "Idempotency-Key": randomUUID() };
const releaseDenied = await request(draftLeasePath, forceRelease, {
  ...releaseHeaders,
  "X-CSRF-Token": "invalid",
});
assert.equal(releaseDenied.status, 403);
for (const result of await Promise.all([
  request(draftLeasePath, forceRelease, releaseHeaders),
  request(draftLeasePath, forceRelease, releaseHeaders),
])) {
  assert.equal(result.status, 200);
  assert.deepEqual(await result.json(), { status: "released" });
}
assert.equal(
  toolResult(
    await callTool("draft_lease_heartbeat", {
      siteId,
      ...guard,
      idempotencyKey: randomUUID(),
    }),
  ).result?.status,
  "stale",
);
console.log(
  "PASS: TLS MCP drafting lease race, foreign token denial, confirmed owner release and stale heartbeat",
);
assert.equal(
  toolResult(
    await callTool("site_rename", {
      siteId,
      label: "mcp-atlas-new",
      idempotencyKey: randomUUID(),
    }),
  ).result?.status,
  "changed",
);
assert.equal((await readDraftDelivery(sharedDraftUrl.hostname)).status, 404);
const renamedDraft = toolResult(
  await callTool("draft_share", {
    siteId,
    idempotencyKey: randomUUID(),
  }),
).result;
assert.ok(renamedDraft?.draftUrl);
const renamedDraftUrl = new URL(renamedDraft.draftUrl);
assert.match(renamedDraftUrl.hostname, /\.mcp-atlas-new\./);
assert.notEqual(
  renamedDraftUrl.hostname.split(".")[0],
  sharedDraftUrl.hostname.split(".")[0],
);
assert.equal((await readDraftDelivery(renamedDraftUrl.hostname)).status, 200);
assert.equal(
  toolResult(
    await callTool("site_trash", { siteId, idempotencyKey: randomUUID() }),
  ).result?.status,
  "trashed",
);
assert.equal((await readDraftDelivery(renamedDraftUrl.hostname)).status, 404);
assert.deepEqual(
  toolResult(await callTool("sites_list", { name: "MCP Atlas" })).sites,
  [],
);
const restoredDraftSite = await request(
  "sites/lifecycle",
  { siteId, action: "restore" },
  {
    ...independent,
    "Idempotency-Key": randomUUID(),
  },
);
assert.equal(restoredDraftSite.status, 200);
assert.equal(
  ((await restoredDraftSite.json()) as { status: string }).status,
  "restored",
);
const sitesAfterRestore = await request(
  "sites/lifecycle",
  undefined,
  independent,
);
assert.equal(sitesAfterRestore.status, 200);
const siteCatalog = (await sitesAfterRestore.json()) as {
  id: string;
  state: string;
  hostname: string;
}[];
assert.equal(siteCatalog.find(({ id }) => id === siteId)?.state, "offline");
assert.equal((await readDraftDelivery(renamedDraftUrl.hostname)).status, 404);
assert.equal((await readDraftDelivery(firstDraftUrl.hostname)).status, 404);
console.log(
  "PASS: HTTP private draft delivery serves stable exact files and directory indexes, refuses staged bytes and untrusted headers, and permanently retires revoked, renamed and trashed links even after offline restore",
);
async function acquireSnapshotGuard() {
  const draft = toolResult(await callTool("draft_read", { siteId }));
  const claim = toolResult(
    await callTool("draft_lease_acquire", {
      siteId,
      draftId: draft.draftId,
      revision: draft.revision,
      idempotencyKey: randomUUID(),
    }),
  ).result;
  assert.equal(claim?.status, "acquired");
  assert.ok(
    draft.draftId &&
      draft.revision !== undefined &&
      claim?.leaseId &&
      claim.workSessionId,
  );
  return {
    draftId: draft.draftId,
    revision: draft.revision,
    leaseId: claim.leaseId,
    workSessionId: claim.workSessionId,
  };
}

const capture = async (
  snapshotGuard: typeof guard,
  settings?: {
    spa: boolean;
    sitemapRoutes?: string[];
    redirects?: {
      from: string;
      to: string;
      status: 301 | 302;
      preserveQuery: boolean;
    }[];
  },
) =>
  toolResult(
    await callTool("version_capture", {
      siteId,
      ...snapshotGuard,
      description: "Fixture version",
      idempotencyKey: randomUUID(),
      settings,
    }),
  ).result;
const beforeCapture = await acquireSnapshotGuard();
assert.equal(
  (await capture(beforeCapture, { spa: false, sitemapRoutes: ["/Missing/"] }))
    ?.status,
  "invalid-sitemap",
);
assert.equal(
  toolResult(await callTool("draft_read", { siteId })).draftId,
  beforeCapture.draftId,
);
const version = await capture(beforeCapture);
assert.equal(version?.status, "captured");
assert.equal(version?.number, 1);
assert.ok(version?.previewUrl && version.versionId);
assert.notEqual(version.draftId, beforeCapture.draftId);
const previewHost = new URL(version.previewUrl).hostname;
const preview = await readDraftDelivery(previewHost);
assert.equal(preview.status, 200);
assert.equal(preview.headers.get("Cache-Control"), "no-cache");
assert.equal(preview.headers.get("X-Robots-Tag"), "noindex, nofollow");
assert.equal(await preview.text(), cleanHtml);
assert.equal((await capture(beforeCapture))?.status, "stale");
const inherited = await acquireSnapshotGuard();
const reused = await capture(inherited);
assert.equal(reused?.status, "reused");
assert.equal(reused?.versionId, version.versionId);
assert.equal(reused?.draftId, inherited.draftId);
assert.equal(reused?.previewUrl, version.previewUrl);
const settingsOnly = await capture(inherited, {
  spa: true,
  redirects: [
    { from: "/old*", to: "/Gallery/", status: 302, preserveQuery: true },
  ],
});
assert.equal(settingsOnly?.status, "captured");
assert.equal(settingsOnly?.number, 2);
assert.ok(settingsOnly?.previewUrl);
assert.ok(settingsOnly.versionId);
const routingPreview = new URL(settingsOnly.previewUrl).hostname;
const rewrittenPreview = await readDraftDelivery(
  routingPreview,
  "/old/example?ref=one",
);
assert.equal(rewrittenPreview.status, 302);
assert.equal(rewrittenPreview.headers.get("Location"), "/Gallery/?ref=one");
assert.equal(
  await (
    await readDraftDelivery(routingPreview, "/client-route", {
      Accept: "text/html",
    })
  ).text(),
  cleanHtml,
);
assert.equal(
  (await readDraftDelivery(routingPreview, "/client-route")).status,
  404,
);
assert.equal(
  (
    await readDraftDelivery(routingPreview, "/gallery/", {
      Accept: "text/html",
    })
  ).status,
  404,
);
const seoPath = (id: string) => `sites/${siteId}/versions/${id}/seo`;
interface FixtureSeoStatus {
  status: string;
  analyzedAt: string | null;
  report: {
    score: number | null;
    pages: { path: string; findings: { code: string; outcome: string }[] }[];
  } | null;
}
async function waitForSeo(id: string, after?: string) {
  for (let attempt = 0; attempt < 30; attempt++) {
    const response = await request(seoPath(id), undefined, independent);
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("Cache-Control"), "no-store");
    const result = (await response.json()) as FixtureSeoStatus;
    assert.notEqual(result.status, "failed");
    if (result.status === "completed" && result.analyzedAt !== after)
      return result;
    await delay(750);
  }
  throw new Error("SEO analysis did not complete.");
}
const firstSeo = await waitForSeo(version.versionId);
const secondSeo = await waitForSeo(settingsOnly.versionId);
assert.equal(
  firstSeo.report?.pages
    .find(({ path }) => path === "/")
    ?.findings.some(
      ({ code, outcome }) => code === "title" && outcome === "high",
    ),
  true,
);
assert.equal(firstSeo.report?.score, secondSeo.report?.score);
assert.equal(
  (await request(seoPath(randomUUID()), undefined, independent)).status,
  404,
);
const protectedSeo = await request(seoPath(version.versionId));
assert.notEqual(protectedSeo.status, 200);
assert.equal(
  toolResult(
    await callTool("seo_report", {
      siteId,
      versionId: version.versionId,
      baselineVersionId: randomUUID(),
    }),
  ).status,
  "not-found",
);
const localizedSeo = JSON.stringify(
  toolResult(
    await callTool("seo_report", {
      siteId,
      versionId: settingsOnly.versionId,
      baselineVersionId: version.versionId,
      language: "tr",
    }),
  ),
);
assert.match(localizedSeo, /Sayfa başlığı/);
assert.match(localizedSeo, /"comparison":\{"overall":0/);
const seoHeaders = { ...independent, "Idempotency-Key": randomUUID() };
assert.deepEqual(
  await (
    await request(seoPath(version.versionId), { action: "analyze" }, seoHeaders)
  ).json(),
  { status: "queued" },
);
const rerunSeo = await waitForSeo(
  version.versionId,
  firstSeo.analyzedAt ?? undefined,
);
assert.deepEqual(rerunSeo.report, firstSeo.report);
assert.deepEqual(
  await (
    await request(seoPath(version.versionId), { action: "analyze" }, seoHeaders)
  ).json(),
  { status: "queued" },
);
const replayedSeo = (await (
  await request(seoPath(version.versionId), undefined, independent)
).json()) as FixtureSeoStatus;
assert.equal(replayedSeo.analyzedAt, rerunSeo.analyzedAt);
assert.equal(
  (
    await request(
      seoPath(settingsOnly.versionId),
      { action: "analyze" },
      seoHeaders,
    )
  ).status,
  409,
);
console.log(
  "PASS: TLS Dashboard and MCP read automatic immutable SEO reports, compare localized versions and replay analysis requests without rescheduling",
);
const afterSettings = await acquireSnapshotGuard();
const updated = await committedUpload(
  afterSettings,
  "<html><p>New draft</p></html>",
  "completed",
);
assert.ok(updated?.draftUrl);
assert.equal(
  await (await readDraftDelivery(new URL(updated.draftUrl).hostname)).text(),
  "<html><p>New draft</p></html>",
);
assert.equal(await (await readDraftDelivery(previewHost)).text(), cleanHtml);
assert.equal(
  await (
    await readDraftDelivery(new URL(settingsOnly.previewUrl).hostname)
  ).text(),
  cleanHtml,
);
assert.equal(
  toolResult(
    await callTool("preview_link_revoke", {
      siteId,
      versionId: version.versionId,
      idempotencyKey: randomUUID(),
    }),
  ).result?.status,
  "revoked",
);
assert.equal((await readDraftDelivery(previewHost)).status, 404);
const sitesAfterCapture = await request(
  "sites/lifecycle",
  undefined,
  independent,
);
assert.equal(sitesAfterCapture.status, 200);
const unchangedCatalog = (await sitesAfterCapture.json()) as {
  id: string;
  state: string;
}[];
assert.equal(
  unchangedCatalog.find(({ id }) => id === siteId)?.state,
  "offline",
);
console.log(
  "PASS: MCP captures immutable previews, reuses unchanged snapshots, rotates draft identity on settings-only changes and preserves preview bytes through later draft edits and revocation",
);
assert.ok(settingsOnly.versionId);
const mcpReset = async (decision?: { action: "cancel" }) =>
  toolResult(
    await callTool("draft_reset", {
      siteId,
      ...afterSettings,
      revision: afterSettings.revision + 1,
      target: { kind: "version", versionId: settingsOnly.versionId },
      decision,
      idempotencyKey: randomUUID(),
    }),
  ).result;
assert.equal((await mcpReset())?.status, "decision-required");
assert.equal((await mcpReset({ action: "cancel" }))?.status, "cancelled");
const panelVersion = (input: object) =>
  request(`sites/${siteId}/versions`, input, {
    ...independent,
    "Idempotency-Key": randomUUID(),
  });
assert.equal(
  (await panelVersion({ action: "trash", versionId: settingsOnly.versionId }))
    .status,
  400,
);
assert.deepEqual(
  await (
    await panelVersion({
      action: "trash",
      versionId: settingsOnly.versionId,
      confirmed: true,
    })
  ).json(),
  { status: "trashed" },
);
assert.equal(
  (await readDraftDelivery(new URL(settingsOnly.previewUrl).hostname)).status,
  404,
);
assert.deepEqual(
  await (
    await panelVersion({ action: "restore", versionId: settingsOnly.versionId })
  ).json(),
  { status: "restored" },
);
assert.equal(
  (await readDraftDelivery(new URL(settingsOnly.previewUrl).hostname)).status,
  404,
);
const resetRelease = await request(
  draftLeasePath,
  {
    leaseId: afterSettings.leaseId,
    processing: "cancel",
  },
  { ...independent, "Idempotency-Key": randomUUID() },
);
assert.deepEqual(await resetRelease.json(), { status: "released" });
const panelReset = await request(
  `sites/${siteId}/draft-reset`,
  {
    draftId: afterSettings.draftId,
    revision: afterSettings.revision + 1,
    target: { kind: "version", versionId: settingsOnly.versionId },
    decision: { action: "save", description: "Preserve the current edit" },
  },
  { ...independent, "Idempotency-Key": randomUUID() },
);
assert.equal(panelReset.status, 200);
const resetOutcome = (await panelReset.json()) as {
  status: string;
  draftId: string;
};
assert.equal(resetOutcome.status, "reset");
assert.notEqual(resetOutcome.draftId, afterSettings.draftId);
assert.equal(
  (await readDraftDelivery(new URL(updated.draftUrl).hostname)).status,
  404,
);
assert.deepEqual(
  await (
    await panelVersion({
      action: "purge",
      versionIds: [settingsOnly.versionId],
      confirmed: true,
    })
  ).json(),
  { status: "not-in-trash" },
);
assert.deepEqual(
  await (
    await panelVersion({
      action: "trash",
      versionId: settingsOnly.versionId,
      confirmed: true,
    })
  ).json(),
  { status: "trashed" },
);
assert.deepEqual(
  await (
    await panelVersion({
      action: "purge",
      versionIds: [settingsOnly.versionId],
      confirmed: true,
    })
  ).json(),
  { status: "purged" },
);
console.log(
  "PASS: guarded MCP reset asks for an explicit decision, Dashboard save-and-reset rotates the draft, and Dashboard-only version trash, restore and confirmed purge preserve revocation",
);
const versionsForPublication = (await (
  await request(`sites/${siteId}/versions`, undefined, independent)
).json()) as { id: string; number: number }[];
const savedForPublication = versionsForPublication.find(
  ({ number }) => number === 3,
);
assert.ok(savedForPublication);
const liveHostname = siteCatalog.find(({ id }) => id === siteId)?.hostname;
assert.ok(liveHostname);
const beforePublish = toolResult(await callTool("draft_read", { siteId }));
const publication = (body: object, key = randomUUID()) =>
  request(`sites/${siteId}/publication`, body, {
    ...independent,
    "Idempotency-Key": key,
  });
assert.equal((await readDraftDelivery(liveHostname)).status, 404);
const firstPublishKey = randomUUID();
const firstPublish = { kind: "publish", versionId: savedForPublication.id };
assert.deepEqual(
  await (await publication(firstPublish, firstPublishKey)).json(),
  {
    status: "published",
    versionId: savedForPublication.id,
  },
);
const beforeRollback = await readDraftDelivery(liveHostname);
const beforeTag = beforeRollback.headers.get("ETag");
assert.ok(beforeTag);
assert.equal(await beforeRollback.text(), "<html><p>New draft</p></html>");
const rollback = toolResult(
  await callTool("version_publish", {
    siteId,
    versionId: version.versionId,
    idempotencyKey: randomUUID(),
  }),
);
assert.equal(rollback.result?.status, "published");
const afterRollback = await readDraftDelivery(liveHostname);
assert.equal(afterRollback.status, 200);
assert.match(afterRollback.headers.get("ETag") ?? "", /^"[a-f0-9]{64}"$/);
const confirmedTag = afterRollback.headers.get("ETag");
assert.ok(confirmedTag);
assert.notEqual(confirmedTag, beforeTag);
const staleTag = await readDraftDelivery(liveHostname, "/", {
  "If-None-Match": beforeTag,
});
assert.equal(staleTag.status, 200);
assert.equal(await staleTag.text(), cleanHtml);
assert.equal(
  (
    await readDraftDelivery(liveHostname, "/", {
      "If-None-Match": confirmedTag,
    })
  ).status,
  304,
);
const liveVersions = (await (
  await request(`sites/${siteId}/versions`, undefined, independent)
).json()) as { id: string; number: number; live: boolean }[];
const liveNumber = liveVersions.find(({ live }) => live)?.number;
assert.ok(liveNumber);
const homeCatalog = (await (
  await request("sites/lifecycle", undefined, independent)
).json()) as {
  id: string;
  liveVersion: number | null;
  previewVersion: number | null;
  traffic: { usedBytes: string; limitBytes: string | null } | null;
}[];
const homeSite = homeCatalog.find(({ id }) => id === siteId);
assert.equal(homeSite?.liveVersion, liveNumber);
assert.ok(
  homeSite.previewVersion === null || homeSite.previewVersion !== liveNumber,
);
assert.match(homeSite.traffic?.limitBytes ?? "", /^\d+$/);
assert.doesNotMatch(JSON.stringify(homeCatalog), /pr-[a-f0-9]{48}|token/i);
const storageResponse = await request(
  "account/storage",
  undefined,
  independent,
);
assert.equal(storageResponse.status, 200);
const storage = (await storageResponse.json()) as Record<string, string>;
assert.deepEqual(Object.keys(storage).sort(), [
  "availableBytes",
  "totalBytes",
  "usedBytes",
]);
assert.ok(BigInt(storage.usedBytes ?? "-1") > 0n);
assert.equal(
  BigInt(storage.usedBytes ?? "0") + BigInt(storage.availableBytes ?? "0"),
  BigInt(storage.totalBytes ?? "-1"),
);
assert.equal((await request("account/storage")).status, 401);
console.log(
  "PASS: Dashboard site list reports the live and newest active preview version with monthly traffic, and account storage reports used, available and total bytes without link URLs",
);
const discovery = await readDraftDelivery(liveHostname, "/sitemap.xml");
assert.equal(discovery.status, 200);
assert.match(
  await discovery.text(),
  new RegExp(liveHostname.replaceAll(".", "\\.")),
);
const indexingPath = `sites/${siteId}/indexing`;
const indexingKey = { ...independent, "Idempotency-Key": randomUUID() };
assert.deepEqual(
  await (await request(indexingPath, undefined, independent)).json(),
  { enabled: true },
);
assert.deepEqual(
  await (await request(indexingPath, { enabled: false }, indexingKey)).json(),
  { enabled: false },
);
assert.equal(
  (await readDraftDelivery(liveHostname)).headers.get("X-Robots-Tag"),
  "noindex, nofollow",
);
assert.match(
  await (await readDraftDelivery(liveHostname, "/robots.txt")).text(),
  /Disallow: \//,
);
assert.equal(
  (await readDraftDelivery(liveHostname, "/%73itemap.xml")).status,
  404,
);
const indexingTool = await callTool("site_indexing_set", {
  siteId,
  enabled: true,
  idempotencyKey: randomUUID(),
});
assert.match(indexingTool.body, /enabled.*true/);
assert.equal(
  (await readDraftDelivery(liveHostname)).headers.get("X-Robots-Tag"),
  null,
);
console.log(
  "PASS: Caddy applies snapshot redirects, navigation-only SPA, case-exact routing, conditional responses and independent live indexing",
);
assert.deepEqual(
  await (await publication(firstPublish, firstPublishKey)).json(),
  {
    status: "published",
    versionId: savedForPublication.id,
  },
);
assert.equal(await (await readDraftDelivery(liveHostname)).text(), cleanHtml);
assert.equal(
  toolResult(await callTool("draft_read", { siteId })).draftId,
  beforePublish.draftId,
);
const replacementPreview = toolResult(
  await callTool("preview_link_issue", {
    siteId,
    versionId: savedForPublication.id,
    idempotencyKey: randomUUID(),
  }),
).result;
assert.equal(replacementPreview?.status, "preview-ready");
assert.ok(replacementPreview.previewUrl);
assert.equal(
  await (
    await readDraftDelivery(new URL(replacementPreview.previewUrl).hostname)
  ).text(),
  "<html><p>New draft</p></html>",
);
const offline = toolResult(
  await callTool("site_unpublish", { siteId, idempotencyKey: randomUUID() }),
);
assert.equal(offline.result?.status, "unpublished");
assert.equal((await readDraftDelivery(liveHostname)).status, 404);
const directGuard = await acquireSnapshotGuard();
const customMissing = "<h1>Fixture custom 404</h1>";
assert.ok(
  await committedUpload(directGuard, customMissing, "completed", "404.html"),
);
const directCommand = {
  siteId,
  ...directGuard,
  revision: directGuard.revision + 1,
  description: "Direct publication fixture",
  idempotencyKey: randomUUID(),
};
const direct = await callTool("draft_publish", directCommand);
const directResult = toolResult(direct);
assert.equal(directResult.result?.status, "published");
assert.deepEqual(
  toolResult(await callTool("draft_publish", directCommand)),
  directResult,
);
assert.equal(await (await readDraftDelivery(liveHostname)).text(), cleanHtml);
const missingAsset = await readDraftDelivery(liveHostname, "/missing.png", {
  Accept: "text/html",
  Range: "bytes=0-6",
});
assert.equal(missingAsset.status, 404);
assert.equal(await missingAsset.text(), customMissing);
const partial = await readDraftDelivery(liveHostname, "/", {
  Range: "bytes=0-5",
});
assert.equal(partial.status, 206);
assert.equal(await partial.text(), cleanHtml.slice(0, 6));
assert.equal((await readDraftDelivery("unknown.invalid")).status, 404);
const routingGuard = await acquireSnapshotGuard();
const savedRouting = toolResult(
  await callTool("draft_routing_set", {
    siteId,
    ...routingGuard,
    idempotencyKey: randomUUID(),
    settings: {
      spa: true,
      redirects: [{ from: "/new-route", to: "/Gallery/", status: 302 }],
    },
  }),
).result;
assert.equal(savedRouting?.status, "saved");
assert.equal(
  toolResult(await callTool("draft_read", { siteId })).revision,
  routingGuard.revision + 1,
);
assert.equal((await readDraftDelivery(liveHostname, "/new-route")).status, 404);
assert.notEqual(
  toolResult(await callTool("draft_read", { siteId })).draftId,
  directGuard.draftId,
);
console.log(
  "PASS: direct and retained publication, rollback, idempotent replay and unpublishing select the expected Caddy live bytes",
);
let otherOwner: Record<string, string> | undefined;
if (process.env.CODOMAIN_VERIFY_USAGE_REPORTS === "1") {
  const run = process.env.CODOMAIN_VERIFICATION_RUN;
  assert.match(run ?? "", /^codomain-check-[a-f0-9]{32}$/);
  const containers = execFileSync(
    "docker",
    [
      "ps",
      "--quiet",
      "--filter",
      `label=com.docker.compose.project=${run}`,
      "--filter",
      "label=com.docker.compose.service=worker",
    ],
    { encoding: "utf8", timeout: 5000 },
  )
    .trim()
    .split("\n");
  assert.equal(containers.length, 1);
  assert.match(containers[0] ?? "", /^[a-f0-9]{12}$/);
  execFileSync(
    "docker",
    [
      "exec",
      "-e",
      "CODOMAIN_INTEGRATION_FIXTURE=disposable",
      containers[0]!,
      "node",
      "apps/worker/test/publish-usage-fixture.ts",
    ],
    { timeout: 15_000 },
  );
  const otherEmail = `usage-${randomUUID()}@example.test`;
  assert.equal(
    (await request("account/register", { ...registration, email: otherEmail }))
      .status,
    200,
  );
  assert.equal(
    (
      await request("account/verification/consume", {
        token: await mailLink("verify-email", undefined, otherEmail),
      })
    ).status,
    200,
  );
  const other = await login(password, true, otherEmail);
  otherOwner = other;
  const otherCredential = await request(mcpPath, issuance, {
    ...other,
    "Idempotency-Key": randomUUID(),
  });
  assert.equal(otherCredential.status, 200);
  const { secret } = (await otherCredential.json()) as { secret?: string };
  assert.ok(secret);
  const otherAuthorization = `Bearer ${secret}`;
  const from = new Date();
  from.setUTCDate(from.getUTCDate() - 1);
  from.setUTCHours(0, 0, 0, 0);
  const until = new Date(from);
  until.setUTCDate(until.getUTCDate() + 3);
  const dates = { from: from.toISOString(), until: until.toISOString() };
  const selected = { ...dates, siteId, period: "hour", surface: "live" };
  const account = { ...dates, period: "day" };
  const endpoint = (query: Record<string, string>) =>
    `account/usage?${new URLSearchParams(query)}`;
  const usage = async (
    query: Record<string, string>,
    headers = independent,
  ) => {
    const result = await request(endpoint(query), undefined, headers);
    assert.equal(result.status, 200);
    assert.equal(result.headers.get("cache-control"), "no-store");
    return (await result.json()) as {
      refreshedAt: string | null;
      totals: { requests: string; pageViews: string; confirmedBytes: string };
      buckets: { start: string; surface: string }[];
    };
  };
  const live = await usage(selected);
  assert.ok(live.refreshedAt && BigInt(live.totals.confirmedBytes) > 0n);
  assert.ok(
    live.buckets.length &&
      live.buckets.every(
        (row) =>
          row.surface === "live" &&
          row.start >= dates.from &&
          row.start < dates.until,
      ),
  );
  assert.deepEqual(toolResult(await callTool("usage_report", selected)), live);
  const totals = await usage(account);
  assert.deepEqual(
    new Set(totals.buckets.map((row) => row.surface)),
    new Set(["live", "draft", "preview"]),
  );
  assert.deepEqual(toolResult(await callTool("usage_report", account)), totals);
  assert.deepEqual(
    (
      await usage({
        ...account,
        from: dates.until,
        until: "2999-01-01T00:00:00.000Z",
      })
    ).buckets,
    [],
  );
  assert.equal(
    (await request(endpoint(selected), undefined, other)).status,
    404,
  );
  assert.equal(
    (
      await request(
        endpoint({ ...selected, siteId: randomUUID() }),
        undefined,
        independent,
      )
    ).status,
    404,
  );
  assert.equal((await request(endpoint(selected))).status, 401);
  assert.equal(
    toolResult(await callTool("usage_report", selected, otherAuthorization))
      .status,
    "not-found",
  );
  const otherReport = await usage(account, other);
  assert.deepEqual(otherReport.buckets, []);
  assert.deepEqual(
    toolResult(await callTool("usage_report", account, otherAuthorization)),
    otherReport,
  );
  const injected = { ...account, accountId: randomUUID() };
  assert.equal(
    (await request(endpoint(injected), undefined, independent)).status,
    400,
  );
  assert.equal(
    toolResult(await callTool("usage_report", injected)).status,
    "invalid-input",
  );
  const reversed = { ...account, until: dates.from };
  assert.equal(
    (await request(endpoint(reversed), undefined, independent)).status,
    400,
  );
  assert.equal(
    toolResult(await callTool("usage_report", reversed)).status,
    "invalid-input",
  );
  console.log(
    "PASS: Dashboard REST and TLS MCP return the same filtered usage reports, reject foreign and anonymous reads, and isolate account totals.",
  );
  const activity = (await (
    await request("account/activity", undefined, independent)
  ).json()) as {
    siteId: string;
    action: string;
    outcome: string;
  }[];
  assert.ok(
    activity.some(
      (event) =>
        event.siteId === siteId &&
        event.action === "site.published" &&
        event.outcome === "completed",
    ),
  );
  const mcpActivity = await callTool("activity_list", {});
  assert.equal(mcpActivity.status, 200);
  assert.deepEqual(
    JSON.parse(mcpActivity.body).result.structuredContent.activity,
    activity,
  );
  assert.deepEqual(
    JSON.parse((await callTool("activity_list", {}, otherAuthorization)).body)
      .result.structuredContent.activity,
    [],
  );
  console.log("PASS: Dashboard and TLS MCP return the same private activity.");
  execFileSync(
    "docker",
    [
      "exec",
      "-e",
      "CODOMAIN_INTEGRATION_FIXTURE=disposable",
      containers[0]!,
      "node",
      "apps/worker/test/publish-usage-fixture.ts",
      email,
    ],
    { timeout: 15_000 },
  );
  function structuredNotices(response: { body: string }) {
    const result = JSON.parse(response.body) as {
      result: {
        structuredContent: { trafficNotices?: { threshold: number }[] };
      };
    };
    return result.result.structuredContent.trafficNotices;
  }
  assert.equal(
    structuredNotices(await callTool("sites_list", {}))?.[0]?.threshold,
    100,
  );
  assert.equal(structuredNotices(await callTool("sites_list", {})), undefined);
  assert.equal(
    structuredNotices(
      await callTool(
        "sites_list",
        {},
        `Bearer ${independentCredential.secret}`,
      ),
    )?.[0]?.threshold,
    100,
  );
  assert.equal(
    structuredNotices(await callTool("sites_list", {}, otherAuthorization)),
    undefined,
  );
  let inbox:
    | {
        unread: number;
        notifications: { id: string; quota: { threshold: number } }[];
      }
    | undefined;
  let receivedMail = false;
  for (
    let attempt = 0;
    attempt < 40 && (!receivedMail || !inbox?.unread);
    attempt++
  ) {
    const response = await request(
      "account/notifications",
      undefined,
      independent,
    );
    assert.equal(response.status, 200);
    inbox = (await response.json()) as typeof inbox;
    const mailbox: Response = await fetch(
      `${origin}/development/mail/api/v1/search?query=${encodeURIComponent(`to:${email}`)}`,
    );
    assert.equal(mailbox.status, 200);
    const result = (await mailbox.json()) as {
      messages: { Subject: string }[];
    };
    receivedMail = (result.messages ?? []).some(({ Subject }) =>
      Subject.includes("%100 eşiğine ulaştı"),
    );
    if (!receivedMail || !inbox?.unread) await delay(500);
  }
  assert.equal(inbox?.unread, 1);
  assert.equal(inbox.notifications[0]?.quota.threshold, 100);
  assert.equal(receivedMail, true);
  assert.deepEqual(
    await (await request("account/notifications", undefined, other)).json(),
    { unread: 0, notifications: [] },
  );
  const notificationId = inbox.notifications[0]!.id;
  assert.equal(
    (
      await request(
        "account/notifications",
        { action: "read", id: notificationId },
        independent,
      )
    ).status,
    200,
  );
  const deletedNotice = await request(
    "account/notifications",
    { action: "delete", id: notificationId },
    independent,
  );
  assert.deepEqual(await deletedNotice.json(), {
    unread: 0,
    notifications: [],
  });
  console.log(
    "PASS: real TLS MCP delivery throttles by credential, the Worker sends localized quota mail, and notification actions stay owner-scoped.",
  );
}
const allowed = await Promise.all(
  Array.from({ length: 9 }, (_, index) =>
    callTool("site_create", {
      name: `Reserved attempt ${index}`,
      label: "panel",
      idempotencyKey: randomUUID(),
    }),
  ),
);
for (const response of allowed)
  assert.equal(toolResult(response).result?.status, "address-unavailable");
const throttled = await callTool("site_create", {
  ...siteCommand,
  idempotencyKey: randomUUID(),
});
assert.equal(throttled.status, 429);
assert.match(throttled.retryAfter ?? "", /^\d+$/);
console.log(
  "PASS: TLS MCP site discovery, shared mutations, replay and conflict, scoped status, Dashboard-only denial and Redis limit",
);
const resetStream = await stream(pending);
const resetBody = { email };
assert.equal(
  (await request("account/password-reset/request", resetBody)).status,
  200,
);
const resetToken = await mailLink("reset-password");
const reset = { password: newPassword, token: resetToken };
assert.equal(
  (await request("account/password-reset/consume", reset)).status,
  200,
);
while (!(await resetStream.read()).done) {
  // A sign-in activity update may already have been buffered before revocation.
}
assert.equal(
  (await request("account/session", undefined, pending)).status,
  401,
);
assert.equal(
  (await request("account/session", undefined, independent)).status,
  401,
);
assert.equal(
  (await request("account/password-reset/consume", reset)).status,
  400,
);
assert.equal((await mcp("tools/list", authorization)).status, 200);
const renewed = await login(newPassword, true);
const independentRenewed = await login(newPassword, true);
const liveBeforeDeletion = {
  kind: "publish",
  versionId: directResult.result?.versionId,
};
assert.ok(liveBeforeDeletion.versionId);
const ownerPublication = await request(
  `sites/${siteId}/publication`,
  liveBeforeDeletion,
  {
    ...renewed,
    "Idempotency-Key": randomUUID(),
  },
);
assert.deepEqual(await ownerPublication.json(), {
  status: "published",
  versionId: liveBeforeDeletion.versionId,
});
assert.equal((await readDraftDelivery(liveHostname)).status, 200);
const supportAdmin = process.env.CODOMAIN_VERIFY_SUPPORT_ADMIN_EMAIL;
let exportAdministrator: Record<string, string> | undefined;
let permittedSiteId: string | undefined;
if (supportAdmin) {
  const cookieFrom = (response: Response, prefix: string) => {
    const cookie = response.headers
      .getSetCookie()
      .find((header) => header.startsWith(`${prefix}=`))
      ?.split(";")[0];
    assert.ok(cookie);
    return { Cookie: cookie };
  };
  const adminLogin = await request("admin/login", {
    email: supportAdmin,
    password: "FixtureAdmin123",
  });
  assert.equal(adminLogin.status, 200);
  const loginMail = await privacyMail(
    "Codomain administrator verification code",
    "Your verification code",
    supportAdmin,
  );
  const loginCode = loginMail.match(/\b[0-9]{6}\b/)?.[0];
  assert.ok(loginCode);
  const adminVerification = await request(
    "admin/login/verify",
    { code: loginCode },
    cookieFrom(adminLogin, "__Host-codomain-admin-otp"),
  );
  assert.equal(adminVerification.status, 200);
  const admin = cookieFrom(adminVerification, "__Host-codomain-admin-session");
  assert.equal(
    (await request("admin/support", undefined, renewed)).status,
    401,
  );
  assert.equal((await request("admin/support", undefined, admin)).status, 404);
  assert.equal(
    (await request("admin/support/begin", { email, reason: "" }, admin)).status,
    400,
  );
  const start = await request(
    "admin/support/begin",
    { email, reason: "Inspect the published fixture" },
    admin,
  );
  assert.equal(start.status, 200);
  const { challengeId } = (await start.json()) as { challengeId: string };
  const supportMail = await privacyMail(
    "Codomain support session code",
    "Your verification code",
    supportAdmin,
  );
  const code = supportMail.match(/\b[0-9]{6}\b/)?.[0];
  assert.ok(code);
  assert.equal(
    (await request("admin/support/confirm", { challengeId, code }, renewed))
      .status,
    401,
  );
  assert.equal((await request("admin/support", undefined, admin)).status, 404);
  assert.equal(
    (await request("admin/support/confirm", { challengeId, code }, admin))
      .status,
    200,
  );
  assert.equal(
    (await request("admin/support/confirm", { challengeId, code }, admin))
      .status,
    401,
  );
  const support = await request("admin/support", undefined, admin);
  assert.equal(support.status, 200);
  const view = (await support.json()) as {
    expiresAt: string;
    sites: { id: string }[];
  };
  assert.ok(view.sites.some(({ id }) => id === siteId));
  assert.ok(
    Math.abs(Date.parse(view.expiresAt) - Date.now() - 30 * 60_000) < 15_000,
  );
  const supportSite = `admin/support/sites/${siteId}`;
  const details = await request(supportSite, undefined, admin);
  assert.equal(details.status, 200);
  const overview = await details.text();
  assert.doesNotMatch(
    overview,
    /"(passwordHash|credentialDigest|previewToken|draftUrl|previewUrl|sha256|csrfToken)"\s*:/,
  );
  const { versions } = JSON.parse(overview) as {
    versions: { number: number; files: { path: string }[] }[];
  };
  const retained = versions.find(({ files }) =>
    files.some(({ path }) => path === "index.html"),
  );
  assert.ok(retained);
  const attachment = await request(
    `${supportSite}/file?path=index.html&version=${retained.number}`,
    undefined,
    admin,
  );
  assert.equal(attachment.status, 200);
  assert.match(
    attachment.headers.get("content-disposition") ?? "",
    /^attachment;/,
  );
  assert.equal(attachment.headers.get("x-content-type-options"), "nosniff");
  assert.match(await attachment.text(), /<html/i);
  assert.equal(
    (await request(`admin/support/sites/${randomUUID()}`, undefined, admin))
      .status,
    404,
  );
  assert.equal((await request(supportSite, { id: siteId }, admin)).status, 404);
  assert.equal(
    (await request(`sites/${siteId}/publication`, { kind: "unpublish" }, admin))
      .status,
    401,
  );
  assert.equal(
    (await request("account/session", undefined, admin)).status,
    401,
  );
  assert.equal((await readDraftDelivery(liveHostname)).status, 200);
  assert.equal((await request("admin/support/end", {}, admin)).status, 200);
  assert.equal((await request(supportSite, undefined, admin)).status, 404);
  assert.equal((await request("admin/session", undefined, admin)).status, 200);
  await privacyMail(
    "Codomain destek oturumu başladı",
    "salt okunur destek oturumu",
  );
  const inbox = await request("account/notifications", undefined, renewed);
  assert.equal(inbox.status, 200);
  const { notifications } = (await inbox.json()) as {
    notifications: { supportStarted?: boolean }[];
  };
  assert.ok(
    notifications.some(({ supportStarted }) => supportStarted === true),
  );
  exportAdministrator = admin;
  const secondSite = await request(
    "sites",
    {
      name: "Permitted export fixture",
      label: `export-${randomUUID().slice(0, 12)}`,
    },
    { ...renewed, "Idempotency-Key": randomUUID() },
  );
  assert.equal(secondSite.status, 200);
  const created = (await secondSite.json()) as {
    status: string;
    siteId?: string;
  };
  assert.equal(created.status, "created");
  permittedSiteId = created.siteId;
  assert.ok(permittedSiteId);
  console.log(
    "PASS: fresh support OTP, read-only scoped inspection, private file attachment, owner notices and explicit return to administration.",
  );
}
const deletionRoute = "account/privacy/deletion";
const schedule = { purpose: "schedule-deletion", password: newPassword };
assert.equal(
  (
    await request(`${deletionRoute}/begin`, schedule, {
      ...renewed,
      "X-CSRF-Token": "wrong",
    })
  ).status,
  403,
);
const deletionStart = await request(
  `${deletionRoute}/begin`,
  schedule,
  renewed,
);
assert.equal(deletionStart.status, 200);
const deletionChallenge = (await deletionStart.json()) as { id: string };
const deletionProof = {
  id: deletionChallenge.id,
  purpose: schedule.purpose,
  code: await privacyCode("schedule"),
};
assert.equal(
  (await request(`${deletionRoute}/confirm`, deletionProof, independentRenewed))
    .status,
  401,
);
const scheduledDeletion = await request(
  `${deletionRoute}/confirm`,
  deletionProof,
  renewed,
);
assert.equal(scheduledDeletion.status, 200);
const { deletionDueAt } = (await scheduledDeletion.json()) as {
  deletionDueAt: string;
};
assert.ok(
  Math.abs(Date.parse(deletionDueAt) - Date.now() - 7 * 86_400_000) < 15_000,
);
const pendingLive = await readDraftDelivery(liveHostname, "/", {
  "Accept-Language": "tr",
});
assert.equal(pendingLive.status, 503);
assert.equal(pendingLive.headers.get("Cache-Control"), "no-store");
assert.equal(pendingLive.headers.get("Content-Language"), "tr");
assert.equal(await pendingLive.text(), "Site geçici olarak kullanılamıyor\n");
assert.equal((await mcp("tools/list", authorization)).status, 401);
assert.equal(
  (await request("account/session", undefined, renewed)).status,
  200,
);
assert.equal(
  (await request("account/profile", { language: "en" }, renewed)).status,
  403,
);
const exportRoute = "account/privacy/exports";
const exportStart = await request(`${exportRoute}/begin`, {}, renewed);
assert.equal(exportStart.status, 200);
const exportChallenge = (await exportStart.json()) as { id: string };
const exportProof = {
  id: exportChallenge.id,
  code: await privacyCode("export"),
};
const exportRequest = await request(
  `${exportRoute}/confirm`,
  exportProof,
  renewed,
);
assert.equal(exportRequest.status, 200);
const exportJob = (await exportRequest.json()) as {
  id: string;
  status: string;
};
assert.equal(exportJob.status, "queued");
assert.equal(
  (await request(`${exportRoute}/confirm`, exportProof, renewed)).status,
  401,
);
const ready = await privacyMail(
  "Codomain veri arşiviniz hazır",
  "Veri dışa aktarma",
);
assert.doesNotMatch(ready, /https?:\/\//);
const ownerExports = (await (
  await request(exportRoute, undefined, renewed)
).json()) as {
  id: string;
  status: string;
  expiresAt: string;
  requestedAt: string;
}[];
const readyExport = ownerExports.find(({ id }) => id === exportJob.id);
assert.equal(readyExport?.status, "ready");
assert.ok(
  readyExport && Date.parse(readyExport.expiresAt) <= Date.parse(deletionDueAt),
);
const downloadRoute = `${exportRoute}/${exportJob.id}/download`;
assert.equal((await request(downloadRoute)).status, 401);
if (otherOwner)
  assert.equal(
    (await request(downloadRoute, undefined, otherOwner)).status,
    404,
  );
const archive = await request(downloadRoute, undefined, renewed);
assert.equal(archive.status, 200);
assert.equal(archive.headers.get("content-type"), "application/zip");
const archiveDirectory = await mkdtemp(
  join(tmpdir(), "codomain-archive-fixture-"),
);
let exportAccountId: string;
try {
  const zip = join(archiveDirectory, "archive.zip");
  await writeFile(zip, Buffer.from(await archive.arrayBuffer()));
  const readZip = (entry: string) =>
    execFileSync("unzip", ["-p", zip, entry], { encoding: "utf8" });
  const metadata = readZip("codomain.json");
  const exported = JSON.parse(metadata) as {
    account: { id: string; email: string };
    sites: { id: string; versions: { id: string; number: number }[] }[];
  };
  assert.equal(exported.account.email, email);
  exportAccountId = exported.account.id;
  if (permittedSiteId)
    assert.ok(exported.sites.some(({ id }) => id === permittedSiteId));
  assert.doesNotMatch(
    metadata,
    /"(passwordHash|previewToken|credentialDigest|sessionToken|csrfToken)"\s*:/,
  );
  const exportedSite = exported.sites.find(({ id }) => id === siteId);
  const exportedVersion = exportedSite?.versions.find(
    ({ id }) => id === liveBeforeDeletion.versionId,
  );
  assert.ok(exportedVersion);
  assert.equal(
    readZip(`sites/${siteId}/versions/${exportedVersion.number}/index.html`),
    cleanHtml,
  );
  if (exportAdministrator && permittedSiteId) {
    assert.ok(readyExport);
    const run = process.env.CODOMAIN_VERIFICATION_RUN;
    assert.match(run ?? "", /^codomain-check-[a-f0-9]{32}$/);
    const worker = execFileSync(
      "docker",
      [
        "ps",
        "-q",
        "--filter",
        `label=com.docker.compose.project=${run}`,
        "--filter",
        "label=com.docker.compose.service=worker",
      ],
      { encoding: "utf8", timeout: 5000 },
    ).trim();
    assert.match(worker, /^[a-f0-9]{12}$/);
    const restrict = {
      accountId: exportAccountId,
      siteId,
      action: "restrict",
      reason: "Exclude the published fixture from owner exports",
    };
    assert.equal(
      (await request("admin/export-restrictions", restrict, renewed)).status,
      401,
    );
    execFileSync("docker", ["pause", worker], { timeout: 5000 });
    try {
      assert.equal(
        (
          await request(
            "admin/export-restrictions",
            restrict,
            exportAdministrator,
          )
        ).status,
        200,
      );
      assert.equal(
        (await request(downloadRoute, undefined, renewed)).status,
        404,
      );
    } finally {
      execFileSync("docker", ["unpause", worker], { timeout: 5000 });
    }
    let replacement: typeof readyExport | undefined;
    for (let attempt = 0; attempt < 60; attempt++) {
      const response = await request(exportRoute, undefined, renewed);
      assert.equal(response.status, 200);
      const rows = (await response.json()) as typeof ownerExports;
      assert.equal(rows.length, ownerExports.length);
      replacement = rows.find(
        ({ id, status }) => id === exportJob.id && status === "ready",
      );
      if (replacement) break;
      await delay(250);
    }
    assert.ok(replacement);
    assert.equal(replacement.requestedAt, readyExport.requestedAt);
    assert.equal(replacement.expiresAt, readyExport.expiresAt);
    const narrowed = await request(downloadRoute, undefined, renewed);
    assert.equal(narrowed.status, 200);
    await writeFile(zip, Buffer.from(await narrowed.arrayBuffer()));
    const entries = execFileSync("unzip", ["-Z1", zip], {
      encoding: "utf8",
    }).split("\n");
    assert.ok(entries.includes(`sites/${permittedSiteId}/draft/`));
    assert.ok(!entries.some((entry) => entry.startsWith(`sites/${siteId}/`)));
    const filtered = readZip("codomain.json");
    assert.ok(!filtered.includes(siteId));
    assert.deepEqual(
      (JSON.parse(filtered) as typeof exported).sites.map(({ id }) => id),
      [permittedSiteId],
    );
    assert.equal(
      (await request("admin/logout", {}, exportAdministrator)).status,
      200,
    );
    console.log(
      "PASS: site export restriction denies the old ZIP with the Worker paused and rebuilds filtered files and JSON under the original request and deadline.",
    );
  }
} finally {
  await rm(archiveDirectory, { recursive: true });
}
console.log(
  "PASS: pending owner deletion allows an OTP-authorized private ZIP with scoped metadata, retained content and a localized ready email.",
);
const cancel = { purpose: "cancel-deletion" };
const cancelStart = await request(`${deletionRoute}/begin`, cancel, renewed);
assert.equal(cancelStart.status, 200);
const cancelChallenge = (await cancelStart.json()) as { id: string };
const cancelledDeletion = await request(
  `${deletionRoute}/confirm`,
  {
    ...cancel,
    id: cancelChallenge.id,
    code: await privacyCode("cancel"),
  },
  renewed,
);
assert.equal(cancelledDeletion.status, 200);
assert.deepEqual(await cancelledDeletion.json(), {
  deletionDueAt: null,
  suspended: false,
  administratorDeletion: false,
  reauthentication: "password",
});
const inbox = await request("account/notifications", undefined, renewed);
assert.equal(inbox.status, 200);
const { notifications } = (await inbox.json()) as {
  notifications: { archiveId?: string; readAt: string | null }[];
};
assert.ok(
  notifications.some(
    ({ archiveId, readAt }) => archiveId === exportJob.id && readAt === null,
  ),
);
assert.equal((await readDraftDelivery(liveHostname)).status, 404);
assert.equal((await mcp("tools/list", authorization)).status, 401);
console.log(
  "PASS: owner deletion and cancellation require session-bound email codes; cancellation keeps live and MCP access offline.",
);
const restoredPublication = await request(
  `sites/${siteId}/publication`,
  liveBeforeDeletion,
  { ...renewed, "Idempotency-Key": randomUUID() },
);
assert.equal(restoredPublication.status, 200);
assert.equal(await (await readDraftDelivery(liveHostname)).text(), cleanHtml);
const revoked = await request(
  mcpPath,
  { action: "revoke", id: issued.credential.id },
  { ...renewed, "Idempotency-Key": randomUUID() },
);
assert.equal(revoked.status, 200);
assert.equal((await mcp("tools/list", authorization)).status, 401);
console.log(
  "PASS: TLS MCP initialization and discovery, one-time disclosure, cookie/plaintext denial, password independence and immediate revoke",
);

const unknown = { email: `${randomUUID()}@example.test` };
for (const route of ["verification/resend", "password-reset/request"]) {
  for (let attempt = 0; attempt < 3; attempt++) {
    const admitted = await request(`account/${route}`, unknown);
    assert.equal(admitted.status, 200);
    assert.deepEqual(await admitted.json(), { accepted: true });
  }
  const limited = await request(`account/${route}`, unknown);
  assert.equal(limited.status, 429);
  assert.ok(Number(limited.headers.get("retry-after")) > 0);
}

for (let attempt = 1; attempt <= 5; attempt++) {
  const incorrect = await request("account/login", { email, password });
  assert.equal(incorrect.status, attempt < 5 ? 401 : 429);
  if (attempt === 5) assert.equal(incorrect.headers.get("retry-after"), "60");
}
assert.equal(
  (await request("account/login", { email, password: newPassword })).status,
  429,
);
console.log(
  "Account HTTP, localized SMTP, link replacement, CSRF, SSE revocation and throttling passed.",
);

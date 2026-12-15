import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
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

async function mailLink(purpose: string, previous?: string): Promise<string> {
  for (let attempt = 0; attempt < 50; attempt++) {
    const search = await fetch(
      `${origin}/development/mail/api/v1/search?query=${encodeURIComponent(`to:${email}`)}`,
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

async function login(credential: string, verified: boolean) {
  const response = await request("account/login", {
    email,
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
await login(newPassword, true);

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

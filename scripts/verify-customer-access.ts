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
const password = "Access456";
const panel = "__Host-codomain-session";

function browser() {
  const cookies = new Map<string, string>();
  return {
    cookies,
    async call(path: string, body?: object, csrf?: string) {
      const response = await fetch(`${origin}/api/v1/${path}`, {
        method: body ? "POST" : "GET",
        headers: {
          Origin: origin ?? "",
          Cookie: [...cookies]
            .map(([name, value]) => `${name}=${value}`)
            .join("; "),
          ...(body ? { "Content-Type": "application/json" } : {}),
          ...(csrf ? { "X-CSRF-Token": csrf } : {}),
        },
        body: body ? JSON.stringify(body) : null,
        signal: AbortSignal.timeout(15_000),
      });
      for (const cookie of response.headers.getSetCookie()) {
        const [pair = ""] = cookie.split(";");
        const separator = pair.indexOf("=");
        const name = pair.slice(0, separator);
        const value = pair.slice(separator + 1);
        if (value) cookies.set(name, value);
        else cookies.delete(name);
      }
      return response;
    },
  };
}

const messages = new Set<string>();
async function mail(subject: string) {
  for (let attempt = 0; attempt < 60; attempt++) {
    const response = await fetch(
      `${origin}/development/mail/api/v1/search?query=${encodeURIComponent(`to:${email}`)}`,
      { signal: AbortSignal.timeout(3000) },
    );
    assert.equal(response.status, 200);
    const search = (await response.json()) as {
      messages?: { ID: string; Subject: string }[];
    };
    for (const message of search.messages ?? []) {
      if (messages.has(message.ID) || message.Subject !== subject) continue;
      messages.add(message.ID);
      const detail = await fetch(
        `${origin}/development/mail/api/v1/message/${encodeURIComponent(message.ID)}`,
        { signal: AbortSignal.timeout(3000) },
      );
      assert.equal(detail.status, 200);
      const payload = (await detail.json()) as { Text: string };
      return payload.Text;
    }
    await delay(200);
  }
  throw new Error("Expected account mail was not delivered.");
}

async function csrf(response: Response) {
  assert.equal(response.status, 200);
  const data = (await response.json()) as { csrfToken: string };
  assert.match(data.csrfToken, /^[A-Za-z0-9_-]{43}$/);
  return data.csrfToken;
}

const primary = browser();
const credentials = { email, password };
const policies = (await (
  await primary.call("account/policies")
).json()) as object;
assert.equal(
  (
    await primary.call("account/register", {
      ...credentials,
      language: "en",
      policies,
    })
  ).status,
  200,
);
const link = (await mail("Verify your Codomain email address")).match(
  /http:\/\/\S+/,
)?.[0];
assert.ok(link);
const token = new URLSearchParams(new URL(link).hash.slice(1)).get("token");
assert.ok(token);
assert.equal(
  (await primary.call("account/verification/consume", { token })).status,
  200,
);
const initialCsrf = await csrf(
  await primary.call("account/login", credentials),
);
assert.equal(
  (await primary.call("account/otp/settings", { enabled: true })).status,
  403,
);
assert.equal(
  (await primary.call("account/otp/settings", { enabled: true }, initialCsrf))
    .status,
  200,
);
assert.equal((await primary.call("account/session")).status, 401);

const otp = await primary.call("account/login", {
  ...credentials,
  remember: true,
});
assert.equal(otp.status, 200);
assert.equal(((await otp.json()) as { status: string }).status, "otp-required");
assert.equal(primary.cookies.has(panel), false);
assert.equal((await primary.call("account/login/otp/resend", {})).status, 429);
const firstCode = (await mail("Codomain sign-in code")).match(/\b\d{6}\b/)?.[0];
assert.ok(firstCode);
for (let attempt = 0; attempt < 5; attempt++) {
  assert.equal(
    (
      await primary.call("account/login/otp/verify", {
        code: firstCode === "000000" ? "111111" : "000000",
      })
    ).status,
    401,
  );
}
assert.equal(
  (await primary.call("account/login/otp/verify", { code: firstCode })).status,
  401,
);
assert.equal(
  (await primary.call("account/login", { ...credentials, remember: true }))
    .status,
  200,
);
const code = (await mail("Codomain sign-in code")).match(/\b\d{6}\b/)?.[0];
assert.ok(code);
const verified = await primary.call("account/login/otp/verify", { code });
assert.ok(
  verified.headers
    .getSetCookie()
    .some(
      (value) =>
        value.startsWith(`${panel}=`) && value.endsWith("Max-Age=2592000"),
    ),
);
const otpCsrf = await csrf(verified);
assert.equal(
  (await primary.call("account/login/otp/verify", { code })).status,
  401,
);
assert.equal(
  (await primary.call("account/otp/settings", { enabled: false }, otpCsrf))
    .status,
  200,
);

const second = browser();
const sessions = [primary, second, browser(), browser(), browser()];
const [overviewCsrf, secondCsrf] = await Promise.all(
  sessions.map(async (client) =>
    csrf(await client.call("account/login", credentials)),
  ),
);
assert.ok(overviewCsrf && secondCsrf);
const onboarding = "account/onboarding";
const initialProgress = { step: "intro", status: "active" };
const savedProgress = { step: "connection", status: "skipped" };
assert.equal((await browser().call(onboarding)).status, 401);
assert.deepEqual(
  await (await primary.call(onboarding)).json(),
  initialProgress,
);
assert.equal((await primary.call(onboarding, savedProgress)).status, 403);
assert.deepEqual(
  await (await primary.call(onboarding, savedProgress, overviewCsrf)).json(),
  savedProgress,
);
assert.deepEqual(await (await second.call(onboarding)).json(), savedProgress);
assert.deepEqual(
  await (await second.call(onboarding, initialProgress, secondCsrf)).json(),
  initialProgress,
);
assert.deepEqual(
  await (await primary.call(onboarding)).json(),
  initialProgress,
);
console.log(
  "Verified saved onboarding progress across sessions, owner authentication, CSRF and restart.",
);
const profileRoute = "account/profile";
assert.equal((await browser().call(profileRoute)).status, 401);
assert.equal(
  (await primary.call(profileRoute, { language: "tr" })).status,
  403,
);
assert.deepEqual(
  await (
    await primary.call(profileRoute, { language: "tr" }, overviewCsrf)
  ).json(),
  { email, language: "tr" },
);
assert.deepEqual(await (await second.call(profileRoute)).json(), {
  email,
  language: "tr",
});
console.log(
  "Verified profile language persists across authenticated sessions.",
);
const preferencesRoute = "account/notification-preferences";
const warningEmail = {
  type: "quota-warning",
  channel: "email",
  enabled: false,
};
assert.equal((await browser().call(preferencesRoute)).status, 401);
assert.equal((await primary.call(preferencesRoute, warningEmail)).status, 403);
assert.equal(
  (
    await primary.call(
      preferencesRoute,
      { ...warningEmail, type: "quota-exhausted" },
      overviewCsrf,
    )
  ).status,
  403,
);
assert.equal(
  (await primary.call(preferencesRoute, warningEmail, overviewCsrf)).status,
  200,
);
assert.equal(
  (
    await primary.call(
      preferencesRoute,
      { ...warningEmail, accountId: randomUUID() },
      overviewCsrf,
    )
  ).status,
  400,
);
const preferences = (await (await second.call(preferencesRoute)).json()) as {
  type: string;
  channel: string;
  enabled: boolean;
  required: boolean;
}[];
assert.deepEqual(
  preferences.filter(
    ({ type }) => type === "quota-warning" || type === "quota-exhausted",
  ),
  [
    {
      type: "quota-warning",
      channel: "dashboard",
      enabled: true,
      required: false,
    },
    { ...warningEmail, required: false },
    {
      type: "quota-exhausted",
      channel: "dashboard",
      enabled: true,
      required: true,
    },
    {
      type: "quota-exhausted",
      channel: "email",
      enabled: true,
      required: true,
    },
  ],
);
console.log(
  "Verified independent optional notification channels and locked required channels across sessions.",
);
const inventory = (await (await primary.call("account/sessions")).json()) as {
  currentId: string;
  sessions: unknown[];
};
assert.equal(inventory.sessions.length, 5);
const current = await primary.call("events");
assert.equal(current.status, 200);
assert.ok(current.body);
const events = current.body.getReader();
const decoder = new TextDecoder();
let frame = "";
while (!frame.includes("\n\n")) {
  const chunk = await events.read();
  assert.equal(chunk.done, false);
  frame += decoder
    .decode(chunk.value, { stream: true })
    .replaceAll("\r\n", "\n");
}
assert.match(frame, /event: refresh/);
const sixth = browser();
const limited = await sixth.call("account/login", credentials);
assert.equal(limited.status, 200);
assert.equal(
  ((await limited.json()) as { status: string }).status,
  "session-limit",
);
assert.equal(sixth.cookies.has(panel), false);
assert.equal((await sixth.call("account/login/sessions")).status, 200);
await csrf(
  await sixth.call("account/login/sessions/replace", {
    id: inventory.currentId,
  }),
);
assert.equal((await events.read()).done, true);
assert.equal((await primary.call("account/session")).status, 401);
assert.equal((await sixth.call("account/session")).status, 200);
const activity = await sixth.call("account/sign-in-activity");
assert.equal(activity.status, 200);
const history = (await activity.json()) as {
  activity: { outcome: string }[];
  alerts: { kind: string }[];
};
assert.ok(history.activity.some(({ outcome }) => outcome === "incorrect-otp"));
assert.ok(history.alerts.some(({ kind }) => kind === "new-device"));
assert.equal((await browser().call("account/sign-in-activity")).status, 401);
await mail("New device signed in to Codomain");
console.log(
  "Customer OTP, Remember me, session admission, replacement SSE revocation, history and device mail passed.",
);

import assert from "node:assert/strict";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { request as httpsRequest } from "node:https";
import { join } from "node:path";
import { text } from "node:stream/consumers";
import { setTimeout as delay } from "node:timers/promises";
import { siteVersionsSchema } from "../contracts/src/sites.ts";

// Prepares one account per client and checks each stage in a browser without
// relying on anything the client reports. Reading a draft or preview issues its
// private link again if the client revoked it.
const panel = "http://localhost";
const stages = [
  "captured",
  "edited",
  "published",
  "updated",
  "rolled-back",
] as const;
type Stage = (typeof stages)[number];

interface Trial {
  client: string;
  language: "en" | "tr";
  email: string;
  password: string;
  siteId: string;
  hostname: string;
  /** The issued connection details. */
  endpoint: string;
  observerToken: string;
}
interface Page {
  status: number;
  sha256: string;
  title: string;
}
interface Observation {
  stage: Stage;
  at: string;
  live: Page;
  draft: Page | null;
  versions: { id: string; number: number; live: boolean; page: Page }[];
}

const directory = process.env.CODOMAIN_TRIAL_DIRECTORY;
if (!directory || !existsSync(join(directory, "environment.json")))
  throw new Error("Start scripts/client-trial.sh and set its directory first.");
const file = (name: string) => join(directory, name);
const save = (name: string, value: string | Buffer) =>
  writeFileSync(file(name), value, { mode: 0o600 });

async function call(
  path: string,
  body?: object,
  headers: Record<string, string> = {},
) {
  const response = await fetch(`${panel}${path}`, {
    method: body ? "POST" : "GET",
    headers: { Origin: panel, "Content-Type": "application/json", ...headers },
    body: body ? JSON.stringify(body) : null,
    signal: AbortSignal.timeout(15_000),
  });
  assert.ok(response.ok, `${path} answered ${response.status}.`);
  return response;
}

const cookies = (response: Response) =>
  response.headers
    .getSetCookie()
    .map((cookie) => cookie.split(";")[0])
    .join("; ");

async function login({ email, password }: Pick<Trial, "email" | "password">) {
  const response = await call("/api/v1/account/login", { email, password });
  const { csrfToken } = (await response.json()) as { csrfToken: string };
  return {
    Cookie: cookies(response),
    "X-CSRF-Token": csrfToken,
  };
}

// The account allows five sessions, so every command ends its own.
const logout = (session: Record<string, string>) =>
  call("/api/v1/account/logout", {}, session);

async function readMail(
  email: string,
  find: (text: string) => string | null | undefined,
) {
  const mail = "/development/mail/api/v1";
  for (let attempt = 0; attempt < 60; attempt++) {
    const search = await call(
      `${mail}/search?query=${encodeURIComponent(`to:${email}`)}`,
    );
    const { messages } = (await search.json()) as {
      messages: { ID: string }[];
    };
    for (const { ID } of messages) {
      const message = await call(`${mail}/message/${ID}`);
      const { Text } = (await message.json()) as { Text: string };
      const found = find(Text);
      if (found) return found;
    }
    await delay(500);
  }
  throw new Error("The expected email did not arrive.");
}

const verificationToken = (email: string) =>
  readMail(email, (text) => {
    const link = /https?:\/\/\S+/.exec(text)?.[0];
    return (
      link && new URLSearchParams(new URL(link).hash.slice(1)).get("token")
    );
  });

// A new installation accepts customers only after its first administrator exists.
async function setUpAdministrator() {
  const token = readFileSync(0, "utf8").trim();
  const email = "administrator@example.test";
  const password = `Trial-${randomBytes(9).toString("hex")}`;
  const claim = await call("/api/v1/admin/setup/claim", { token });
  const session = { Cookie: cookies(claim) };
  await call(
    "/api/v1/admin/setup/prepare",
    {
      email,
      password,
      language: "en",
      smtp: {
        connection: { kind: "local" },
        sender: { name: "Codomain", address: "codomain@example.test" },
        connectionTimeoutMs: 3000,
      },
    },
    session,
  );
  const code = await readMail(email, (text) => /^\D+(\d{6})\b/.exec(text)?.[1]);
  await call("/api/v1/admin/setup/finish", { code }, session);
  save("administrator.json", `${JSON.stringify({ email, password })}\n`);
}

async function seed(client: string, language: string) {
  assert.match(client, /^[a-z]{2,16}$/, "Use a short lowercase client name.");
  assert.ok(language === "en" || language === "tr", "Choose en or tr.");
  assert.ok(
    !existsSync(file(`${client}.json`)),
    "This client is already seeded.",
  );
  const email = `${client}-${randomBytes(4).toString("hex")}@example.test`;
  const password = `Trial-${randomBytes(9).toString("hex")}`;
  const policies = (await (
    await call("/api/v1/account/policies")
  ).json()) as object;
  await call("/api/v1/account/register", {
    email,
    password,
    language,
    policies,
  });
  await call("/api/v1/account/verification/consume", {
    token: await verificationToken(email),
  });
  const session = await login({ email, password });
  let site: { siteId?: string; hostname?: string };
  let issued: { secret?: string; endpoint?: string };
  try {
    const mutation = () => ({ ...session, "Idempotency-Key": randomUUID() });
    site = (await (
      await call(
        "/api/v1/sites",
        { name: "Atlas", label: `atlas-${client}` },
        mutation(),
      )
    ).json()) as typeof site;
    issued = (await (
      await call(
        "/api/v1/account/mcp-credentials",
        { action: "issue", name: "Trial observer", days: 7 },
        mutation(),
      )
    ).json()) as typeof issued;
  } finally {
    await logout(session);
  }
  assert.ok(
    site.siteId && site.hostname && issued.secret && issued.endpoint,
    "The trial account is incomplete.",
  );
  const trial: Trial = {
    client,
    language,
    email,
    password,
    siteId: site.siteId,
    hostname: site.hostname,
    endpoint: issued.endpoint,
    observerToken: issued.secret,
  };
  save(`${client}.json`, `${JSON.stringify(trial, null, 2)}\n`);
  console.log(
    `Seeded ${client}: sign in at ${panel}/account with the values in ${file(`${client}.json`)}.`,
  );
}

async function draftUrl(trial: Trial) {
  const body = JSON.stringify({
    jsonrpc: "2.0",
    id: 1,
    method: "tools/call",
    params: {
      name: "draft_share",
      arguments: { siteId: trial.siteId, idempotencyKey: randomUUID() },
    },
  });
  const answer = await new Promise<string>((resolve, reject) => {
    const request = httpsRequest(
      "https://localhost:8443/mcp",
      {
        method: "POST",
        ca: readFileSync(file("root.crt")),
        signal: AbortSignal.timeout(15_000),
        headers: {
          Authorization: `Bearer ${trial.observerToken}`,
          Accept: "application/json, text/event-stream",
          "Content-Type": "application/json",
        },
      },
      (response) => text(response).then(resolve, reject),
    );
    request.on("error", reject);
    request.end(body);
  });
  const url = /https?:\/\/draft-[a-zA-Z0-9.-]+/.exec(answer)?.[0];
  // A new draft has no link until its first upload, for example after a capture.
  assert.ok(
    url || answer.includes("no-link"),
    "The draft link is unavailable.",
  );
  return url;
}

async function openBrowser() {
  const created = await fetch("http://127.0.0.1:9222/json/new?about%3Ablank", {
    method: "PUT",
  });
  const { id: tab, webSocketDebuggerUrl } = (await created.json()) as {
    id: string;
    webSocketDebuggerUrl: string;
  };
  const socket = new WebSocket(webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    socket.addEventListener("open", resolve, { once: true });
    socket.addEventListener("error", reject, { once: true });
  });
  let sequence = 0;
  let loaded = () => {};
  type Reply = { result?: unknown; error?: { message: string } };
  const pending = new Map<number, (reply: Reply) => void>();
  socket.addEventListener("message", ({ data }) => {
    const message = JSON.parse(String(data)) as Reply & {
      id?: number;
      method?: string;
    };
    if (message.id !== undefined) pending.get(message.id)?.(message);
    if (message.method === "Page.loadEventFired") loaded();
  });
  const send = (method: string, params: object = {}) =>
    new Promise<unknown>((resolve, reject) => {
      const id = ++sequence;
      pending.set(id, ({ result, error }) =>
        error ? reject(new Error(error.message)) : resolve(result),
      );
      socket.send(JSON.stringify({ id, method, params }));
    });
  await send("Page.enable");
  return {
    async read(url: string, screenshot: string): Promise<Page> {
      const load = new Promise<void>((resolve) => (loaded = resolve));
      const navigation = (await send("Page.navigate", { url })) as {
        errorText?: string;
      };
      assert.ok(
        !navigation.errorText,
        `The browser failed: ${navigation.errorText}`,
      );
      await Promise.race([
        load,
        delay(20_000, undefined, { ref: false }).then(() => {
          throw new Error("The page did not finish loading.");
        }),
      ]);
      const { result } = (await send("Runtime.evaluate", {
        expression: `fetch(location.href, { cache: "no-store" }).then(async (response) => ({ status: response.status, body: await response.text(), title: document.title }))`,
        awaitPromise: true,
        returnByValue: true,
      })) as {
        result: { value: { status: number; body: string; title: string } };
      };
      const { data } = (await send("Page.captureScreenshot")) as {
        data: string;
      };
      save(screenshot, Buffer.from(data, "base64"));
      const { status, body, title } = result.value;
      return {
        status,
        title,
        sha256: createHash("sha256").update(body).digest("hex"),
      };
    },
    async close() {
      socket.close();
      await fetch(`http://127.0.0.1:9222/json/close/${tab}`);
    },
  };
}

function assertStage(current: Observation, earlier: Observation[]) {
  const { stage, live, draft, versions } = current;
  const version = (id?: string) => versions.find((item) => item.id === id);
  const selected = versions.find((item) => item.live);
  const original = earlier.find((item) => item.stage === "captured")
    ?.versions[0];
  if (stage === "captured") {
    assert.equal(versions.length, 1, "Expected exactly one captured version.");
    assert.equal(versions[0]?.page.status, 200, "The preview does not open.");
    assert.equal(live.status, 404, "The site is live before publication.");
    return;
  }
  assert.ok(original, "Record the captured stage first.");
  assert.deepEqual(
    version(original.id)?.page,
    original.page,
    "The first version changed.",
  );
  if (stage === "edited") {
    assert.equal(draft?.status, 200, "The draft does not open.");
    assert.notEqual(
      draft?.sha256,
      original.page.sha256,
      "The draft did not change.",
    );
    assert.equal(live.status, 404, "The site is live before publication.");
  } else if (stage === "updated") {
    assert.ok(
      selected && selected.id !== original.id,
      "The second version is not live.",
    );
    assert.equal(live.status, 200, "The live site does not open.");
    assert.notEqual(
      live.sha256,
      original.page.sha256,
      "The live page did not change.",
    );
  } else {
    assert.equal(selected?.id, original.id, "The first version is not live.");
    assert.deepEqual(
      live,
      original.page,
      "The live page differs from the approved preview.",
    );
  }
  if (stage === "rolled-back") {
    const updated = earlier.find((item) => item.stage === "updated");
    const replaced = updated?.versions.find((item) => item.live);
    assert.ok(updated && replaced, "Record the updated stage first.");
    assert.deepEqual(
      version(replaced.id)?.page,
      updated.live,
      "The second version was not retained.",
    );
  }
}

async function check(client: string, stage: string) {
  assert.ok(
    stages.includes(stage as Stage),
    `Choose a stage: ${stages.join(", ")}.`,
  );
  const trial = JSON.parse(
    readFileSync(file(`${client}.json`), "utf8"),
  ) as Trial;
  const evidence = file(`${client}-evidence.json`);
  const earlier = existsSync(evidence)
    ? (JSON.parse(readFileSync(evidence, "utf8")) as Observation[])
    : [];
  const session = await login(trial);
  const versionsPath = `/api/v1/sites/${trial.siteId}/versions`;
  let browser: Awaited<ReturnType<typeof openBrowser>> | undefined;
  try {
    const retained = siteVersionsSchema
      .parse(await (await call(versionsPath, undefined, session)).json())
      .filter(({ trashExpiresAt }) => !trashExpiresAt);
    browser = await openBrowser();
    const shot = (name: string) => `${client}-${stage}-${name}.png`;
    const live = await browser.read(`http://${trial.hostname}/`, shot("live"));
    const link = await draftUrl(trial);
    const draft = link ? await browser.read(link, shot("draft")) : null;
    const versions: Observation["versions"] = [];
    for (const { id, number, live: selected } of retained) {
      if (selected) {
        versions.push({ id, number, live: true, page: live });
        continue;
      }
      const { previewUrl } = (await (
        await call(
          versionsPath,
          { action: "preview", versionId: id },
          { ...session, "Idempotency-Key": randomUUID() },
        )
      ).json()) as { previewUrl: string };
      const page = await browser.read(previewUrl, shot(`v${number}`));
      versions.push({ id, number, live: false, page });
    }
    const current: Observation = {
      stage: stage as Stage,
      at: new Date().toISOString(),
      live,
      draft,
      versions,
    };
    assertStage(current, earlier);
    // Private links stay out of the evidence.
    save(
      `${client}-evidence.json`,
      `${JSON.stringify([...earlier.filter((item) => item.stage !== stage), current], null, 2)}\n`,
    );
    console.log(`PASS: ${client} ${stage}`);
    console.log(JSON.stringify(current, null, 2));
  } finally {
    await browser?.close();
    await logout(session);
  }
}

const [command, client = "", argument = ""] = process.argv.slice(2);
if (command === "administrator") await setUpAdministrator();
else if (command === "seed") await seed(client, argument);
else if (command === "check") await check(client, argument);
else
  throw new Error(
    "Usage: client-trial.ts administrator | seed CLIENT en|tr | check CLIENT STAGE",
  );

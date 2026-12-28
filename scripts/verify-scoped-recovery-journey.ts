import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { readdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { text } from "node:stream/consumers";
import { setTimeout as sleep } from "node:timers/promises";
import { gunzipSync } from "node:zlib";

if (process.env.CODOMAIN_INTEGRATION_FIXTURE !== "disposable")
  throw new Error("Run only against disposable verification services.");

const panel = "https://panel.codomain.test";
const customer = "https://restored.codomain.test/";
const email = `recovery-${randomUUID()}@example.test`;
const password = "FixtureAdmin123";
const recovery = 'section[aria-labelledby="admin-scoped-recovery"]';

const seen = new Set<string>();
async function codeFromMail(subject: string) {
  for (let attempt = 0; attempt < 30; attempt++) {
    const search = await fetch(
      `http://smtp:8025/api/v1/search?query=${encodeURIComponent(`to:${email}`)}`,
    );
    const { messages } = (await search.json()) as {
      messages: { ID: string; Subject: string }[];
    };
    const message = messages.find(
      ({ ID, Subject }) => !seen.has(ID) && Subject === subject,
    );
    if (message) {
      seen.add(message.ID);
      const response = await fetch(
        `http://smtp:8025/api/v1/message/${message.ID}`,
      );
      const { Text } = (await response.json()) as { Text: string };
      const code = /^\D+(\d{6})\b/.exec(Text)?.[1];
      assert.ok(code);
      return code;
    }
    await sleep(500);
  }
  throw new Error(`No mail arrived with the subject: ${subject}`);
}

async function createAdministrator(token: string) {
  let cookies = "";
  const call = async (path: string, body: object) => {
    const response = await fetch(`${panel}/api/v1/admin/setup/${path}`, {
      method: "POST",
      headers: {
        Origin: panel,
        "Content-Type": "application/json",
        Cookie: cookies,
      },
      body: JSON.stringify(body),
    });
    assert.equal(response.status, 200, `Administrator setup: ${path}`);
    const issued = response.headers.getSetCookie();
    if (issued.length)
      cookies = issued.map((cookie) => cookie.split(";")[0]).join("; ");
  };
  await call("claim", { token });
  await call("prepare", {
    email,
    password,
    language: "en",
    smtp: {
      connection: { kind: "local" },
      sender: { name: "Codomain", address: "codomain@example.test" },
      connectionTimeoutMs: 3000,
    },
  });
  await call("finish", {
    code: await codeFromMail("Codomain administrator verification code"),
  });
}

// Drives the browser that shares this container's network namespace.
async function openPage(url: string) {
  const created = await fetch(
    `http://127.0.0.1:9222/json/new?${encodeURIComponent(url)}`,
    { method: "PUT" },
  );
  const { webSocketDebuggerUrl } = (await created.json()) as {
    webSocketDebuggerUrl: string;
  };
  const socket = new WebSocket(webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    socket.addEventListener("open", resolve, { once: true });
    socket.addEventListener("error", reject, { once: true });
  });
  let sequence = 0;
  const pending = new Map<number, (message: string) => void>();
  socket.addEventListener("message", ({ data }) => {
    const { id } = JSON.parse(String(data)) as { id?: number };
    if (id !== undefined) pending.get(id)?.(String(data));
  });
  const send = async (method: string, params: object) => {
    const id = ++sequence;
    const answer = await new Promise<string>((resolve) => {
      pending.set(id, resolve);
      socket.send(JSON.stringify({ id, method, params }));
    });
    pending.delete(id);
    return JSON.parse(answer) as {
      result?: { result?: { value?: unknown }; exceptionDetails?: object };
    };
  };
  const evaluate = async (expression: string) => {
    const { result } = await send("Runtime.evaluate", {
      expression,
      returnByValue: true,
    });
    return result?.exceptionDetails ? undefined : result?.result?.value;
  };
  const visibleText = (selector: string) =>
    evaluate(`document.querySelector(${JSON.stringify(selector)})?.innerText`);
  const waitFor = async (expression: string, seconds = 30) => {
    for (let attempt = 0; attempt < seconds * 4; attempt++) {
      const value = await evaluate(expression);
      if (value) return value;
      await sleep(250);
    }
    console.error(await visibleText("main"));
    throw new Error(`The panel never reached: ${expression}`);
  };
  return {
    visibleText,
    waitFor,
    async submit(fields: Record<string, string>) {
      let form = "";
      for (const [selector, value] of Object.entries(fields)) {
        const input = `document.querySelector(${JSON.stringify(selector)})`;
        form = `${input}.closest("form")`;
        // Typing before hydration would submit the form without React.
        await waitFor(
          `${input} && Object.keys(${form}).some((key) => key.startsWith("__reactProps"))`,
        );
        await evaluate(`${input}.focus()`);
        await send("Input.insertText", { text: value });
        assert.equal(await evaluate(`${input}.value`), value);
      }
      await evaluate(
        `${form}.querySelector("button:not([type=button])").click()`,
      );
    },
    click: (label: string) =>
      waitFor(
        `(() => { const button = [...document.querySelectorAll("button")].find((item) => item.textContent === ${JSON.stringify(label)} && !item.disabled); button?.click(); return Boolean(button); })()`,
      ),
  };
}

async function recoverFromPanel() {
  const { token, preview } = JSON.parse(await text(process.stdin)) as {
    token: string;
    preview: { previewSha256: string; target: { siteId: string } };
  };
  const lost = await fetch(customer);
  assert.equal(lost.status, 404, "The live site should have lost its page.");
  await createAdministrator(token);

  const page = await openPage(`${panel}/admin`);
  await page.submit({
    "input[name=email]": email,
    "input[name=password]": password,
  });
  await page.submit({
    "input[name=code]": await codeFromMail(
      "Codomain administrator verification code",
    ),
  });
  await page.submit({
    [`${recovery} input[name=digest]`]: preview.previewSha256,
  });
  await page.waitFor(
    `Boolean(document.querySelector(${JSON.stringify(`${recovery} input[name=reason]`)}))`,
  );
  const impact = String(await page.visibleText(recovery));
  for (const expected of [
    preview.target.siteId,
    preview.previewSha256,
    "index.html",
    "current-only.html",
  ])
    assert.ok(impact.includes(expected), `The preview omitted ${expected}.`);
  await page.submit({
    [`${recovery} input[name=reason]`]: "Recover the lost customer page",
    [`${recovery} input[name=password]`]: password,
  });
  await page.submit({
    [`${recovery} input[name=code]`]: await codeFromMail(
      "Codomain administrative action confirmation code",
    ),
  });
  assert.equal((await fetch(customer)).status, 404);
  await page.click("Start recovery");
  const backupId = await page.waitFor(
    `(() => { const status = document.querySelector(${JSON.stringify(`${recovery} [role=status]`)}); return status?.textContent.includes("The recovery is complete") && status.querySelector("code")?.textContent; })()`,
    120,
  );
  const restored = await fetch(customer);
  assert.equal(restored.status, 200);
  assert.equal(await restored.text(), "Restored customer content");
  console.log(backupId);
}

async function verifyBackup(root: string, id: string, sha256: string) {
  const manifest = await readFile(join(root, `${id}.json`));
  assert.equal(createHash("sha256").update(manifest).digest("hex"), sha256);
  const { files } = JSON.parse(manifest.toString()) as {
    files: { path: string; sha256: string; size: number }[];
  };
  assert.ok(files.some(({ path }) => path === "current-only.html"));
  for (const file of files) {
    const bytes = gunzipSync(
      await readFile(join(root, "objects", `${file.sha256}.gz`)),
    );
    assert.equal(bytes.length, file.size);
    assert.equal(createHash("sha256").update(bytes).digest("hex"), file.sha256);
  }
}

async function ageOtherBackups(root: string, keptId: string) {
  let aged = 0;
  for (const name of await readdir(root)) {
    if (!name.endsWith(".json") || name === `${keptId}.json`) continue;
    const path = join(root, name);
    const manifest = JSON.parse(await readFile(path, "utf8")) as object;
    const completedAt = new Date(Date.now() - 31 * 86_400_000).toISOString();
    await writeFile(path, JSON.stringify({ ...manifest, completedAt }));
    aged++;
  }
  assert.ok(aged > 0);
  console.log(aged);
}

const [mode, root = "", id = "", sha256 = ""] = process.argv.slice(2);
if (mode === "panel") await recoverFromPanel();
else if (mode === "verify-backup") await verifyBackup(root, id, sha256);
else if (mode === "age-other-backups") await ageOtherBackups(root, id);
else throw new Error("Expected panel, verify-backup or age-other-backups.");
process.exit();

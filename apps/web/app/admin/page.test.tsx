import { Window } from "happy-dom";
import { act, type ReactElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import AdminSignInPage from "./page";
import AdminSetupPage from "./setup/page";

const fetchReply = vi.fn<typeof fetch>();
const retentionReply = vi.fn<typeof fetch>();
const accountsReply = vi.fn<typeof fetch>();
const supportReply = vi.fn<typeof fetch>();
vi.mock("../../src/api-client", async (importOriginal) => {
  const original =
    await importOriginal<typeof import("../../src/api-client")>();
  return {
    createPanelApi: () => {
      const client = original.createPanelApi("http://localhost");
      client.use({
        onRequest: ({ request }) =>
          request.url.endsWith("/admin/notification-retention")
            ? retentionReply(request)
            : new URL(request.url).pathname.startsWith("/api/v1/admin/accounts")
              ? accountsReply(request)
              : new URL(request.url).pathname.startsWith(
                    "/api/v1/admin/support",
                  )
                ? supportReply(request)
                : fetchReply(request),
      });
      return client;
    },
  };
});

let window: Window;
let root: Root;
beforeEach(() => {
  window = new Window({ url: "http://localhost/admin" });
  window.document.body.innerHTML = "<div></div>";
  vi.stubGlobal("window", window);
  vi.stubGlobal("self", window);
  vi.stubGlobal("document", window.document);
  vi.stubGlobal("FormData", window.FormData);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  fetchReply.mockReset();
  retentionReply.mockReset().mockResolvedValue(Response.json({ days: 90 }));
  accountsReply.mockReset().mockImplementation(async () => Response.json([]));
  supportReply
    .mockReset()
    .mockImplementation(async () => Response.json({}, { status: 404 }));
});
afterEach(async () => {
  await act(async () => root.unmount());
  await window.happyDOM.close();
  vi.unstubAllGlobals();
});

async function mount(page: ReactElement) {
  root = createRoot(document.querySelector("div")!);
  await act(async () => root.render(page));
}

async function submit(fields: Record<string, string> = {}) {
  await act(async () => {
    for (const [name, value] of Object.entries(fields))
      document.querySelector<HTMLInputElement>(`input[name=${name}]`)!.value =
        value;
    document.querySelector<HTMLFormElement>("form")!.requestSubmit();
  });
}

const credential = { email: "admin@example.test", password: "Fixture123" };
it("opens scoped support with a fresh email code, displays file attachments and returns to administration", async () => {
  fetchReply.mockResolvedValueOnce(Response.json({ accepted: true }));
  const id = crypto.randomUUID();
  const expiresAt = new Date(Date.now() + 30 * 60_000).toISOString();
  const site = { id, name: "Owner site", state: "online" };
  let open = false;
  let codeSent = false;
  supportReply.mockImplementation(async (input) => {
    const request = input as Request;
    const path = new URL(request.url).pathname;
    if (path.endsWith("/begin")) {
      expect(await request.json()).toEqual({
        email: "owner@example.test",
        reason: "Inspect a file",
      });
      if (!codeSent) {
        codeSent = true;
        return Response.json({}, { status: 429 });
      }
      return Response.json({ challengeId: id, expiresAt });
    }
    if (path.endsWith("/confirm")) {
      expect(await request.json()).toEqual({ challengeId: id, code: "123456" });
      open = true;
      return Response.json({ expiresAt });
    }
    if (path.endsWith("/end")) {
      open = false;
      return Response.json({ accepted: true });
    }
    if (!open) return Response.json({}, { status: 404 });
    if (path.endsWith(id))
      return Response.json({
        expiresAt,
        site,
        draft: { revision: 3, files: [{ path: "index.html", size: 25 }] },
        versions: [{ number: 1, description: "Saved", files: [] }],
      });
    return Response.json({ expiresAt, sites: [site] });
  });
  await mount(<AdminSignInPage />);
  const section = document.querySelector(
    "section[aria-labelledby=admin-support]",
  )!;
  const form = section.querySelector<HTMLFormElement>("form")!;
  await act(async () => {
    form.querySelector<HTMLInputElement>("input[name=email]")!.value =
      "owner@example.test";
    form.querySelector<HTMLTextAreaElement>("textarea")!.value =
      "Inspect a file";
    form.requestSubmit();
  });
  expect(section.textContent).toContain("recently requested");
  await act(async () => form.requestSubmit());
  expect(section.textContent).toContain("Check your administrator email");
  await act(async () => {
    form.querySelector<HTMLInputElement>("input[name=code]")!.value = "123456";
    form.requestSubmit();
  });
  expect(section.querySelector("[role=alert]")?.textContent).toContain(
    "Read-only support",
  );
  expect(document.querySelector("#administrators")).toBeNull();
  const click = async (name: string) =>
    act(async () => {
      [...section.querySelectorAll("button")]
        .find((button) => button.textContent === name)
        ?.click();
    });
  await click(site.name);
  expect(section.textContent).toContain("Draft — Revision 3");
  expect(section.querySelector("a[download]")?.getAttribute("href")).toBe(
    `/api/v1/admin/support/sites/${id}/file?path=index.html`,
  );
  await click("End support");
  expect(section.querySelector("[role=alert]")).toBeNull();
  expect(document.querySelector("#administrators")).toBeTruthy();
});

it("adds an independent administrator and surfaces when last-admin protection blocks a change", async () => {
  fetchReply.mockResolvedValueOnce(Response.json({ accepted: true }));
  const id = crypto.randomUUID();
  let added = false;
  accountsReply.mockImplementation(async (input) => {
    const request = input as Request;
    if (request.method === "GET") {
      return Response.json(
        added
          ? [
              {
                id,
                email: credential.email,
                language: "en",
                verifiedAt: null,
                disabledAt: null,
              },
            ]
          : [],
      );
    }
    if (request.url.endsWith("/change")) {
      expect(await request.json()).toEqual({ id, action: "disable" });
      return Response.json({}, { status: 409 });
    }
    expect(await request.json()).toEqual({ ...credential, language: "en" });
    added = true;
    return Response.json({ accepted: true });
  });
  await mount(<AdminSignInPage />);
  const section = document.querySelector(
    "section[aria-labelledby=administrators]",
  )!;
  await act(async () => {
    for (const [name, value] of Object.entries(credential))
      section.querySelector<HTMLInputElement>(`input[name=${name}]`)!.value =
        value;
    section.querySelector<HTMLFormElement>("form")!.requestSubmit();
  });
  expect(section.textContent).toContain(
    `${credential.email} — Awaiting email verification`,
  );
  const disable = [...section.querySelectorAll("button")].find(
    (button) => button.textContent === "Disable",
  );
  await act(async () => disable?.click());
  expect(section.querySelector("[role=alert]")?.textContent).toContain(
    "last active administrator",
  );
});

it("loads and saves the retention of new notifications after administrator sign-in", async () => {
  fetchReply.mockResolvedValueOnce(Response.json({ accepted: true }));
  retentionReply
    .mockResolvedValueOnce(Response.json({ days: 90 }))
    .mockImplementationOnce(async (input) => {
      const request = input as Request;
      expect(request.method).toBe("POST");
      expect(await request.json()).toEqual({ days: 180 });
      return Response.json({ days: 180 });
    });
  await mount(<AdminSignInPage />);
  const input = document.querySelector<HTMLInputElement>("input[name=days]")!;
  expect(input.value).toBe("90");
  await act(async () => {
    input.value = "180";
    input.form?.requestSubmit();
  });
  expect(
    document.querySelector<HTMLInputElement>("input[name=days]")?.value,
  ).toBe("180");
  expect(document.body.textContent).toContain("Notification retention saved.");
});

it("finishes the setup only after SMTP and email verification, then presents the recovery codes", async () => {
  const recoveryCodes = ["recovery-code-one", "recovery-code-two"];
  fetchReply
    .mockResolvedValueOnce(Response.json({ accepted: true }))
    .mockResolvedValueOnce(Response.json({ status: "smtp-test-failed" }))
    .mockResolvedValueOnce(Response.json({ status: "code-sent" }))
    .mockResolvedValueOnce(Response.json({ recoveryCodes }));
  await mount(<AdminSetupPage />);
  await submit({ token: "a".repeat(43) });
  const inputs = { ...credential, senderAddress: "notify@example.test" };
  await submit(inputs);
  expect(document.querySelector("[role=alert]")?.textContent).toContain(
    "SMTP test failed",
  );
  await submit(inputs);
  expect(document.querySelector("input[name=password]")).toBeNull();
  await submit({ code: "123456" });
  expect(
    [...document.querySelectorAll("ol code")].map((item) => item.textContent),
  ).toEqual(recoveryCodes);
  expect(document.querySelector("form")).toBeNull();
});

it("keeps normal sign-in in the email-code stage until verified and switches to recovery on SMTP failure", async () => {
  fetchReply
    .mockResolvedValueOnce(Response.json({}, { status: 401 }))
    .mockResolvedValueOnce(Response.json({ status: "otp-required" }))
    .mockResolvedValueOnce(Response.json({}, { status: 401 }))
    .mockResolvedValueOnce(Response.json({ accepted: true }))
    .mockResolvedValueOnce(Response.json({ accepted: true }))
    .mockResolvedValueOnce(Response.json({ status: "mail-unavailable" }))
    .mockResolvedValueOnce(Response.json({ status: "signed-in" }));
  await mount(<AdminSignInPage />);
  await submit(credential);
  expect(document.querySelector("input[name=code]")).toBeTruthy();
  const resend = [...document.querySelectorAll("button")].find((button) =>
    button.textContent?.startsWith("Resend code"),
  );
  expect(resend?.disabled).toBe(true);
  await submit({ code: "111111" });
  expect(document.querySelector("[role=alert]")).toBeTruthy();
  await submit({ code: "123456" });
  expect(document.body.textContent).toContain(
    "Administrator access is active.",
  );
  await submit();
  await submit(credential);
  expect(document.querySelector("[role=alert]")?.textContent).toContain(
    "Email is unavailable.",
  );
  await act(async () =>
    document.querySelector<HTMLInputElement>("input[type=checkbox]")!.click(),
  );
  await submit({ ...credential, recovery: "b".repeat(43) });
  expect(document.body.textContent).toContain(
    "Administrator access is active.",
  );
});

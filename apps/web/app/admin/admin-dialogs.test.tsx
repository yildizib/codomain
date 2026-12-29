// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render } from "@testing-library/react";
import type { ReactElement } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { PanelIntlProvider } from "../../src/i18n/provider";
import { Administrators } from "./administrators";
import { AnnouncementDrafts } from "./announcement-drafts";
import { limitValue, Limits } from "./limits";
import { MailDelivery } from "./mail-delivery";
import { MailTemplates } from "./mail-templates";
import { SmtpSettings } from "./smtp-settings";

const reply = vi.fn<typeof fetch>();
vi.mock("../../src/api-client", async (importOriginal) => {
  const original =
    await importOriginal<typeof import("../../src/api-client")>();
  return {
    createPanelApi: () => {
      const client = original.createPanelApi("http://localhost");
      client.use({ onRequest: ({ request }) => reply(request) });
      return client;
    },
  };
});
vi.mock("next/navigation", () => ({
  usePathname: () => "/admin",
  useRouter: () => ({ push: vi.fn() }),
  useParams: () => ({}),
}));

beforeEach(() => {
  window.localStorage.setItem("codomain-language", "en");
  reply
    .mockReset()
    .mockImplementation(async () => Response.json({}, { status: 404 }));
});
afterEach(cleanup);

async function mount(element: ReactElement, language: "en" | "tr" = "en") {
  window.localStorage.setItem("codomain-language", language);
  await act(async () => {
    render(<PanelIntlProvider>{element}</PanelIntlProvider>);
  });
}
const text = () => document.body.textContent ?? "";
const button = (name: string | RegExp) =>
  [...document.querySelectorAll("button")].find((candidate) => {
    const label =
      candidate.getAttribute("aria-label") ?? candidate.textContent ?? "";
    return typeof name === "string" ? label === name : name.test(label);
  });
async function click(name: string | RegExp) {
  const found = button(name);
  expect(found, String(name)).toBeDefined();
  await act(async () => found?.click());
}
function type(selector: string, value: string) {
  const field = document.querySelector<HTMLInputElement>(selector);
  expect(field, selector).not.toBeNull();
  fireEvent.change(field!, { target: { value } });
}
async function submit(root: ParentNode = document) {
  await act(async () => {
    // Clicking catches a form whose button does not submit it.
    const send = root.querySelector<HTMLButtonElement>(
      'form button[type="submit"]',
    );
    expect(send).not.toBeNull();
    send?.click();
  });
}
const posted = () =>
  reply.mock.calls
    .map(([request]) => request as Request)
    .filter((request) => request.method === "POST");

it("converts limit input to whole bytes in decimal units", () => {
  expect(limitValue("monthly-site-traffic-bytes", "2")).toBe(2_000_000_000);
  expect(limitValue("account-storage-bytes", "500")).toBe(500_000_000);
  expect(limitValue("upload-file-bytes", "1.5")).toBe(1_500_000);
  expect(limitValue("panel-sessions", "4")).toBe(4);
  expect(limitValue("panel-sessions", "  ")).toBeNull();
});

it("saves only the changed platform limits, in bytes, with the shared reason", async () => {
  reply.mockImplementation(async () => Response.json({ accepted: true }));
  await mount(<Limits />);
  type("textarea", "Adjust capacity");
  await submit();
  expect(text()).toContain("Enter at least one value");
  expect(posted()).toHaveLength(0);
  type('input[name="value:monthly-site-traffic-bytes"]', "2");
  type('input[name="value:panel-sessions"]', "4");
  type("textarea", "Adjust capacity");
  await submit();
  const bodies = await Promise.all(posted().map((request) => request.json()));
  expect(bodies).toEqual(
    expect.arrayContaining([
      {
        resource: "panel-sessions",
        accountId: null,
        value: 4,
        reason: "Adjust capacity",
      },
      {
        resource: "monthly-site-traffic-bytes",
        accountId: null,
        value: 2_000_000_000,
        reason: "Adjust capacity",
      },
    ]),
  );
  expect(bodies).toHaveLength(2);
  expect(text()).toContain("Limit saved.");
});

it("loads the email delivery report on open and resends one row or all eligible rows", async () => {
  const mailId = crypto.randomUUID();
  const otherId = crypto.randomUUID();
  const attempt = {
    attemptId: crypto.randomUUID(),
    mailId,
    resendable: true,
    recipient: "owner@example.test",
    language: "tr",
    type: "quota-warning",
    template: "quota-notice",
    status: "failed",
    retryCount: 2,
    startedAt: "2026-12-15T09:00:00.000Z",
    finishedAt: "2026-12-15T09:01:00.000Z",
    nextAttemptAt: null,
    error: "smtp-rejected",
    responseCode: 550,
    messageId: "<quota-fixture>",
  };
  reply.mockImplementation(async (input) => {
    const request = input as Request;
    const path = new URL(request.url).pathname;
    if (request.method === "POST") {
      const body = await request.clone().json();
      return Response.json(
        path.endsWith("/resend") ? { queued: body.ids } : body,
      );
    }
    if (path.endsWith("/delivery-policy"))
      return Response.json({ retryMinutes: [1, 5], retentionMonths: 6 });
    if (path.endsWith("/quota"))
      return Response.json([
        attempt,
        {
          ...attempt,
          attemptId: crypto.randomUUID(),
          mailId: otherId,
          recipient: "other@example.test",
        },
        {
          ...attempt,
          attemptId: crypto.randomUUID(),
          mailId: crypto.randomUUID(),
          resendable: false,
          recipient: "stale@example.test",
        },
      ]);
    return Response.json([]);
  });
  await mount(<MailDelivery />);
  expect(text()).toContain("owner@example.test");
  expect(text()).toContain("Cannot be resent");
  expect(text()).not.toContain(mailId);
  expect(document.querySelectorAll('input[type="checkbox"]')).toHaveLength(0);

  await click(/^Resend: owner@example.test/);
  expect(await posted()[0]?.json()).toEqual({ ids: [mailId] });
  expect(text()).toContain("rechecks whether each email is still relevant");
  await click("Resend all eligible");
  expect(await posted()[1]?.json()).toEqual({ ids: [mailId, otherId] });
  expect(text()).toContain("Queued: 2. No longer eligible: 0.");

  type('input[name="retryMinutes"]', "1,,5");
  await submit(document.querySelector("#mail-policy-heading")!.parentElement!);
  expect(text()).toContain("Check the retry intervals");
  expect(posted()).toHaveLength(2);
  type('input[name="retryMinutes"]', " 3, 8 ");
  type('input[name="retentionMonths"]', "9");
  await submit(document.querySelector("#mail-policy-heading")!.parentElement!);
  expect(await posted()[2]?.json()).toEqual({
    retryMinutes: [3, 8],
    retentionMonths: 9,
  });
});

it("localizes a failed delivery load and shows the empty state after a refresh", async () => {
  reply.mockRejectedValue(new Error("Fixture network failure"));
  await mount(<MailDelivery />, "tr");
  expect(document.querySelector('[role="alert"]')?.textContent).toBe(
    "E-posta teslimat geçmişi yüklenemedi.",
  );
  reply.mockImplementation(async (input) =>
    new URL((input as Request).url).pathname.endsWith("/delivery-policy")
      ? Response.json({ retryMinutes: [], retentionMonths: 6 })
      : Response.json([]),
  );
  await click("Yenile");
  expect(text()).toContain("Kayıtlı teslimat denemesi yok.");
  expect(document.querySelector('[role="alert"]')).toBeNull();
});

it("previews a template in a dialog and sends a test without a chosen recipient", async () => {
  const requests: { path: string; body: unknown }[] = [];
  reply.mockImplementation(async (input) => {
    const request = input as Request;
    const path = new URL(request.url).pathname;
    requests.push({ path, body: await request.json() });
    return path.endsWith("/preview")
      ? Response.json({
          subject: "Örnek konu",
          text: "Örnek metin",
          html: "<p>Örnek HTML</p>",
        })
      : Response.json({ status: "sent" });
  });
  await mount(<MailTemplates />, "tr");
  await click("Şablonu önizle: E-posta doğrulama");
  expect(text()).toContain("Örnek konu");
  const frame = document.querySelector("iframe");
  expect(frame?.getAttribute("sandbox")).toBe("");
  expect(frame?.getAttribute("srcdoc")).toContain("<p>Örnek HTML</p>");
  await click("Sınama e-postası gönder");
  expect(document.querySelector('[role="status"]')?.textContent).toBe(
    "Sınama e-postası teslimat için kabul edildi.",
  );
  const body = { template: "verify-email", language: "tr" };
  expect(requests).toEqual([
    { path: "/api/v1/admin/mail/templates/preview", body },
    { path: "/api/v1/admin/mail/templates/test", body },
  ]);
});

it("opens the sending method dialog, clears the password after a failure and confirms a replacement", async () => {
  await mount(<SmtpSettings />);
  expect(document.querySelector("form")).toBeNull();
  await click("Change method");
  const dialog = document.querySelector('[role="dialog"]')!;
  fireEvent.change(dialog.querySelector("select")!, {
    target: { value: "external" },
  });
  const fields = {
    host: "relay.example.test",
    username: "operator",
    password: "relay-fixture",
    senderAddress: "sender@example.test",
  };
  const fill = () => {
    for (const [name, value] of Object.entries(fields))
      type(`input[name="${name}"]`, value);
  };
  fill();
  reply.mockImplementationOnce(async () => Response.json({}, { status: 503 }));
  await submit(dialog);
  expect(await posted()[0]?.json()).toEqual({
    connection: {
      kind: "external",
      host: "relay.example.test",
      port: 587,
      transport: "starttls",
      auth: { username: "operator", password: "relay-fixture" },
    },
    sender: { name: "Codomain", address: "sender@example.test" },
    connectionTimeoutMs: 10_000,
  });
  expect(
    document.querySelector<HTMLInputElement>('input[name="password"]')?.value,
  ).toBe("");
  expect(document.querySelector('[role="status"]')?.textContent).toMatch(
    /could not be activated/,
  );
  fill();
  reply.mockResolvedValueOnce(Response.json({ status: "changed" }));
  await submit(document.querySelector('[role="dialog"]')!);
  expect(document.querySelector('[role="dialog"]')).toBeNull();
  expect(document.querySelector('[role="status"]')?.textContent).toBe(
    "The tested settings are active.",
  );
});

it("adds an administrator from a dialog and surfaces last-admin protection", async () => {
  const id = crypto.randomUUID();
  const credential = { email: "admin@example.test", password: "Fixture123" };
  let added = false;
  reply.mockImplementation(async (input) => {
    const request = input as Request;
    if (request.method === "GET")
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
    if (request.url.endsWith("/change")) {
      expect(await request.json()).toEqual({ id, action: "disable" });
      return Response.json({}, { status: 409 });
    }
    expect(await request.json()).toEqual({ ...credential, language: "en" });
    added = true;
    return Response.json({ accepted: true });
  });
  await mount(<Administrators />);
  expect(document.querySelector('input[name="email"]')).toBeNull();
  await click("Add administrator");
  type('input[name="email"]', credential.email);
  type('input[name="password"]', credential.password);
  await submit(document.querySelector('[role="dialog"]')!);
  expect(document.querySelector('[role="dialog"]')).toBeNull();
  expect(text()).toContain(credential.email);
  expect(text()).toContain("Awaiting email verification");
  await click(`Disable: ${credential.email}`);
  expect(document.querySelector("[role=alert]")?.textContent).toContain(
    "last active administrator",
  );
  await click("Add administrator");
  expect(
    document.querySelector('[role="dialog"] [role=alert]'),
    "an earlier failure does not belong to the new form",
  ).toBeNull();
});

it("lists drafts on open, resets with New announcement and previews while typing", async () => {
  const draft = {
    id: crypto.randomUUID(),
    version: 3,
    content: {
      severity: "warning",
      translations: {
        en: { title: "Planned work", body: "Short pause" },
        tr: null,
      },
    },
    updatedAt: "2026-12-15T09:00:00.000Z",
  };
  reply.mockImplementation(async () => Response.json([draft]));
  await mount(<AnnouncementDrafts />);
  expect(text()).toContain("Planned work");
  expect(text()).toContain("Draft");
  expect(text()).not.toContain(draft.id);
  type('input[name="en-title"]', "Typed title");
  type('textarea[name="en-body"]', "Typed body");
  const preview = document.querySelector('article[aria-label="Preview draft"]');
  expect(preview?.textContent).toContain("Typed title");
  await click("Preview draft");
  type('input[name="en-title"]', "Changed title");
  expect(preview?.textContent).toContain("Changed title");
  await click("New announcement");
  expect(
    document.querySelector<HTMLInputElement>('input[name="en-title"]')?.value,
  ).toBe("");
});

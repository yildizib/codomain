// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { PanelIntlProvider } from "../../src/i18n/provider";
import { SupportGate, SupportStart } from "./support";

const supportReply = vi.fn<typeof fetch>();
vi.mock("../../src/api-client", async (importOriginal) => {
  const original =
    await importOriginal<typeof import("../../src/api-client")>();
  return {
    createPanelApi: () => {
      const client = original.createPanelApi("http://localhost");
      client.use({ onRequest: ({ request }) => supportReply(request) });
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
  supportReply
    .mockReset()
    .mockImplementation(async () => Response.json({}, { status: 404 }));
});
afterEach(cleanup);

it("opens scoped support with a fresh email code, displays file attachments and returns to administration", async () => {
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
  render(
    <PanelIntlProvider>
      <SupportGate>
        <h2 id="administrators">Administrators</h2>
        <SupportStart email="owner@example.test" open onOpenChange={() => {}} />
      </SupportGate>
    </PanelIntlProvider>,
  );
  await act(async () => {});
  const dialog = () => document.querySelector("[role=dialog]")!;
  const form = () => dialog().querySelector<HTMLFormElement>("form")!;
  await act(async () => {
    fireEvent.change(form().querySelector("textarea")!, {
      target: { value: "Inspect a file" },
    });
    form().requestSubmit();
  });
  expect(dialog().textContent).toContain("recently requested");
  await act(async () => form().requestSubmit());
  expect(dialog().textContent).toContain("Check your administrator email");
  await act(async () => {
    fireEvent.change(form().querySelector("input[name=code]")!, {
      target: { value: "123456" },
    });
    form().requestSubmit();
  });
  const section = document.body;
  expect(section.querySelector("[role=alert]")?.textContent).toContain(
    "read-only",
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

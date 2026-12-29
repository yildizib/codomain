// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { PanelIntlProvider } from "../../../src/i18n/provider";
import NotificationsPage from "./page";

vi.mock("next/navigation", () => ({
  usePathname: () => "/account/notifications",
}));
const respond = vi.fn<typeof fetch>();
vi.mock("../../../src/api-client", async (importOriginal) => {
  const original =
    await importOriginal<typeof import("../../../src/api-client")>();
  return {
    createPanelApi: () => {
      const api = original.createPanelApi("http://localhost");
      api.use({ onRequest: ({ request }) => respond(request) });
      return api;
    },
  };
});

beforeEach(() => window.localStorage.clear());
afterEach(cleanup);

it("has one heading with tabs for notifications and activity, read-only while deletion is pending", async () => {
  respond.mockImplementation(async (request) => {
    if (!(request instanceof Request)) throw new Error("Expected request.");
    const path = new URL(request.url).pathname;
    if (path.endsWith("/account/session"))
      return Response.json({ verified: true, csrfToken: "proof" });
    if (path.endsWith("/account/privacy"))
      return Response.json({
        deletionDueAt: "2027-01-01T00:00:00.000Z",
        reauthentication: "password",
      });
    if (path.endsWith("/account/notifications"))
      return Response.json({
        unread: 1,
        notifications: [
          {
            id: crypto.randomUUID(),
            supportStarted: true,
            occurredAt: "2026-12-16T00:00:00.000Z",
            readAt: null,
          },
        ],
      });
    if (path.endsWith("/account/activity")) return Response.json([]);
    return Response.json([]);
  });
  render(
    <PanelIntlProvider>
      <NotificationsPage />
    </PanelIntlProvider>,
  );
  await screen.findByText(/read-only support session/);
  expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
  expect(
    screen.queryByRole("button", { name: "Delete notification" }),
  ).toBeNull();
  fireEvent.mouseDown(screen.getByRole("tab", { name: "Activity" }));
  fireEvent.keyDown(screen.getByRole("tab", { name: "Activity" }), {
    key: "Enter",
  });
  fireEvent.click(screen.getByRole("tab", { name: "Activity" }));
  await screen.findByText("No activity yet.");
});

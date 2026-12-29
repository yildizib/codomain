// @vitest-environment happy-dom
import {
  cleanup,
  fireEvent,
  render as bare,
  screen,
  waitFor,
} from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { PanelIntlProvider } from "../../i18n/provider";
import { AdminFrame } from "./admin-frame";
import { CustomerFrame } from "./customer-frame";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn() }),
  usePathname: () => "/",
}));

const replies = vi.hoisted(() => new Map<string, unknown>());
const posts = vi.hoisted(
  () => [] as { path: string; headers: unknown; body?: unknown }[],
);
vi.mock("../../api-client", () => ({
  createPanelApi: () => ({
    GET: (path: string) => {
      const reply = replies.get(path);
      if (reply instanceof Error) return Promise.reject(reply);
      return Promise.resolve({
        data: reply,
        response: { status: reply === undefined ? 401 : 200 },
      });
    },
    POST: (
      path: string,
      options?: {
        params?: { header?: unknown };
        headers?: unknown;
        body?: unknown;
      },
    ) => {
      posts.push({
        path,
        headers: options?.params?.header ?? options?.headers,
        ...(options?.body ? { body: options.body } : {}),
      });
      return Promise.resolve({ data: { accepted: true }, error: undefined });
    },
  }),
}));

function render(ui: ReactNode) {
  return bare(<PanelIntlProvider>{ui}</PanelIntlProvider>);
}

beforeEach(() => {
  window.localStorage.clear();
  replies.clear();
  posts.length = 0;
});
afterEach(cleanup);

const csrf = "c".repeat(43);

it("shows a signed-in customer the shell, content and unread count", async () => {
  replies.set("/api/v1/account/session", { verified: true, csrfToken: csrf });
  replies.set("/api/v1/account/notifications", {
    unread: 3,
    notifications: [],
  });
  render(
    <CustomerFrame section="usage">
      {(session) => <p>Content {session.csrfToken.length}</p>}
    </CustomerFrame>,
  );
  expect(screen.getByRole("status").textContent).toBe("Loading");
  expect(await screen.findByText("Content 43")).toBeTruthy();
  for (const link of screen.getAllByRole("link", { name: "Usage" }))
    expect(link.getAttribute("aria-current")).toBe("page");
  await waitFor(() =>
    expect(
      screen.getAllByText("3 unread notifications").length,
    ).toBeGreaterThan(0),
  );
});

it("shows the panel in the language saved on the account and saves a new choice there", async () => {
  replies.set("/api/v1/account/session", { verified: true, csrfToken: csrf });
  replies.set("/api/v1/account/profile", {
    email: "owner@example.test",
    language: "tr",
  });
  render(
    <CustomerFrame section="usage">
      <p>Content</p>
    </CustomerFrame>,
  );
  await waitFor(() =>
    expect(screen.getAllByRole("link", { name: "Kullanım" })).not.toHaveLength(
      0,
    ),
  );
  fireEvent.click(screen.getAllByRole("button", { name: "English" })[0]!);
  expect(screen.getAllByRole("link", { name: "Usage" })).not.toHaveLength(0);
  await waitFor(() =>
    expect(posts).toEqual([
      {
        path: "/api/v1/account/profile",
        headers: { "X-CSRF-Token": csrf },
        body: { language: "en" },
      },
    ]),
  );
});

it("asks an anonymous customer to sign in instead of showing content", async () => {
  render(
    <CustomerFrame section="sites">
      <p>Secret content</p>
    </CustomerFrame>,
  );
  const link = await screen.findByRole("link", { name: "Sign in" });
  expect(link.getAttribute("href")).toBe("/account");
  expect(screen.queryByText("Secret content")).toBeNull();
});

it("asks an unverified customer to sign in", async () => {
  replies.set("/api/v1/account/session", { verified: false, csrfToken: csrf });
  render(
    <CustomerFrame section="sites">
      <p>Secret content</p>
    </CustomerFrame>,
  );
  expect(await screen.findByRole("link", { name: "Sign in" })).toBeTruthy();
  expect(screen.queryByText("Secret content")).toBeNull();
});

it("reports an unreachable service with a retry", async () => {
  replies.set("/api/v1/account/session", new Error("offline"));
  render(
    <CustomerFrame section="sites">
      <p>Secret content</p>
    </CustomerFrame>,
  );
  expect((await screen.findByRole("alert")).textContent).toContain(
    "The service is temporarily unavailable.",
  );
  expect(screen.getByRole("button", { name: "Try again" })).toBeTruthy();
});

it("passes sign out to the page and returns to the sign-in link", async () => {
  replies.set("/api/v1/account/session", { verified: true, csrfToken: csrf });
  render(
    <CustomerFrame section="settings">
      {(session) => (
        <button type="button" onClick={() => void session.signOut()}>
          Sign out
        </button>
      )}
    </CustomerFrame>,
  );
  (await screen.findByRole("button", { name: "Sign out" })).click();
  await waitFor(() =>
    expect(posts).toEqual([
      { path: "/api/v1/account/logout", headers: { "X-CSRF-Token": csrf } },
    ]),
  );
  expect(await screen.findByRole("link", { name: "Sign in" })).toBeTruthy();
});

it("keeps content visible without a guard", async () => {
  render(
    <CustomerFrame section="assistants" guard={false}>
      <p>Legacy page</p>
    </CustomerFrame>,
  );
  expect(screen.getByText("Legacy page")).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Sign out" })).toBeNull();
});

it("guards administration pages with the administrator session", async () => {
  render(
    <AdminFrame section="audit">
      <p>Audit content</p>
    </AdminFrame>,
  );
  const link = await screen.findByRole("link", { name: "Sign in" });
  expect(link.getAttribute("href")).toBe("/admin");
  expect(screen.queryByText("Audit content")).toBeNull();
  cleanup();

  replies.set("/api/v1/admin/session", { accepted: true });
  render(
    <AdminFrame section="audit">
      <p>Audit content</p>
    </AdminFrame>,
  );
  expect(await screen.findByText("Audit content")).toBeTruthy();
  expect(
    screen
      .getByRole("link", { name: "Audit log" })
      .getAttribute("aria-current"),
  ).toBe("page");
  screen.getAllByRole("button", { name: "Sign out" })[0]?.click();
  await waitFor(() =>
    expect(posts.map((post) => post.path)).toEqual(["/api/v1/admin/logout"]),
  );
  expect(await screen.findByRole("link", { name: "Sign in" })).toBeTruthy();
});

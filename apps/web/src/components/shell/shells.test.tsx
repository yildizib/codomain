// @vitest-environment happy-dom
import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { PanelIntlProvider } from "../../i18n/provider";
import { AdminShell } from "./admin-shell";
import { CustomerShell } from "./customer-shell";
import {
  adminNavigation,
  adminSectionFor,
  customerNavigation,
  customerSectionFor,
} from "./navigation";

beforeEach(() => window.localStorage.clear());
afterEach(cleanup);

function customer(props: Partial<Parameters<typeof CustomerShell>[0]> = {}) {
  const onLanguageChange = vi.fn();
  const onSignOut = vi.fn();
  render(
    <PanelIntlProvider>
      <CustomerShell
        current="sites"
        language="en"
        onLanguageChange={onLanguageChange}
        onSignOut={onSignOut}
        unreadCount={2}
        {...props}
      >
        <h1>Page</h1>
      </CustomerShell>
    </PanelIntlProvider>,
  );
  return { onLanguageChange, onSignOut };
}

it("maps paths to the section they belong to", () => {
  expect(customerSectionFor("/account")).toBe("overview");
  expect(customerSectionFor("/sites")).toBe("sites");
  expect(customerSectionFor("/sites/manage")).toBe("sites");
  expect(customerSectionFor("/account/assistants")).toBe("assistants");
  expect(customerSectionFor("/account/usage")).toBe("usage");
  expect(customerSectionFor("/account/notifications")).toBe("notifications");
  expect(customerSectionFor("/account/settings")).toBe("settings");
  expect(customerSectionFor("/elsewhere")).toBeUndefined();
  expect(adminSectionFor("/admin")).toBe("status");
  expect(adminSectionFor("/admin/customers")).toBe("customers");
  expect(adminSectionFor("/admin/audit")).toBe("audit");
  expect(adminSectionFor("/admin/setup")).toBeUndefined();
  expect(customerNavigation.map((item) => item.href)).toEqual([
    "/account",
    "/sites",
    "/account/assistants",
    "/account/usage",
    "/account/notifications",
    "/account/settings",
  ]);
  expect(adminNavigation.map((item) => item.href)).toEqual([
    "/admin",
    "/admin/customers",
    "/admin/announcements",
    "/admin/email",
    "/admin/limits",
    "/admin/maintenance",
    "/admin/administrators",
    "/admin/audit",
  ]);
});

it("offers real links with the current page marked in the sidebar", () => {
  customer();
  const primary = screen.getByRole("navigation", { name: "Panel" });
  const links = within(primary).getAllByRole("link");
  expect(links.map((link) => link.textContent)).toEqual([
    "Overview",
    "Sites",
    "Assistants",
    "Usage",
  ]);
  expect(links.map((link) => link.getAttribute("href"))).toEqual([
    "/account",
    "/sites",
    "/account/assistants",
    "/account/usage",
  ]);
  expect(links.map((link) => link.getAttribute("aria-current"))).toEqual([
    null,
    "page",
    null,
    null,
  ]);
});

it("shows notifications with the unread count, settings and sign out", () => {
  const { onSignOut } = customer();
  const account = screen.getByRole("navigation", { name: "Account" });
  const notifications = within(account).getByRole("link", {
    name: /Notifications/,
  });
  expect(notifications.getAttribute("href")).toBe("/account/notifications");
  expect(notifications.textContent).toContain("2");
  expect(notifications.textContent).toContain("2 unread notifications");
  expect(
    within(account)
      .getByRole("link", { name: "Settings" })
      .getAttribute("href"),
  ).toBe("/account/settings");
  fireEvent.click(
    screen.getAllByRole("button", { name: "Sign out" })[0] as HTMLElement,
  );
  expect(onSignOut).toHaveBeenCalledOnce();
});

it("shows a five-item tab bar and a bell with a dot on mobile", () => {
  customer({ current: "usage" });
  const tabs = screen.getByRole("navigation", { name: "Panel sections" });
  const items = within(tabs).getAllByRole("link");
  expect(items.map((link) => link.textContent)).toEqual([
    "Summary",
    "Sites",
    "Assistants",
    "Usage",
    "Settings",
  ]);
  expect(
    items.find((link) => link.getAttribute("aria-current") === "page")
      ?.textContent,
  ).toBe("Usage");
  const bell = screen
    .getAllByRole("link", { name: /Notifications/ })
    .find((link) => link.querySelector("[data-dot]"));
  expect(bell?.getAttribute("href")).toBe("/account/notifications");
});

it("has a skip link, one main landmark and a page title", () => {
  customer();
  const skip = screen.getByRole("link", { name: "Skip to content" });
  expect(skip.getAttribute("href")).toBe("#main");
  expect(screen.getAllByRole("main")).toHaveLength(1);
  expect(screen.getByRole("main").id).toBe("main");
  expect(document.title).toBe("Sites · Codomain");
});

it("uses a given page title and hides sign out without a handler", () => {
  customer({
    pageTitle: "Atlas Mimarlık",
    onSignOut: undefined,
    unreadCount: 0,
  });
  expect(document.title).toBe("Atlas Mimarlık · Codomain");
  expect(screen.queryByRole("button", { name: "Sign out" })).toBeNull();
  expect(document.querySelector("[data-dot]")).toBeNull();
});

it("switches language and appearance", () => {
  const { onLanguageChange } = customer();
  const switcher = screen.getAllByRole("group", {
    name: "Language",
  })[0] as HTMLElement;
  fireEvent.click(within(switcher).getByRole("button", { name: "Türkçe" }));
  expect(onLanguageChange).toHaveBeenCalledWith("tr");
  const appearance = screen.getAllByLabelText(
    "Appearance",
  )[0] as HTMLSelectElement;
  fireEvent.change(appearance, { target: { value: "dark" } });
  expect(document.documentElement.dataset.appearance).toBe("dark");
});

it("speaks Turkish when the language is Turkish", () => {
  window.localStorage.setItem("codomain-language", "tr");
  customer({ language: "tr" });
  expect(screen.getByRole("navigation", { name: "Panel" })).toBeTruthy();
  expect(screen.getByRole("link", { name: "Genel bakış" })).toBeTruthy();
  expect(
    screen.getAllByRole("button", { name: "Çıkış yap" }).length,
  ).toBeGreaterThan(0);
  expect(document.title).toBe("Siteler · Codomain");
});

function admin(props: Partial<Parameters<typeof AdminShell>[0]> = {}) {
  const onSignOut = vi.fn();
  const onLanguageChange = vi.fn();
  render(
    <PanelIntlProvider>
      <AdminShell
        current="customers"
        language="en"
        onLanguageChange={onLanguageChange}
        onSignOut={onSignOut}
        onNavigate={vi.fn()}
        {...props}
      >
        <h1>Admin page</h1>
      </AdminShell>
    </PanelIntlProvider>,
  );
  return { onSignOut, onLanguageChange };
}

it("lists the eight administration sections as real links", () => {
  admin();
  const nav = screen.getByRole("navigation", {
    name: "Administration sections",
  });
  const links = within(nav).getAllByRole("link");
  expect(links.map((link) => link.textContent)).toEqual([
    "Status",
    "Customers",
    "Announcements",
    "Email",
    "Limits",
    "Maintenance",
    "Administrators",
    "Audit log",
  ]);
  expect(
    links.filter((link) => link.getAttribute("aria-current") === "page"),
  ).toHaveLength(1);
  expect(links[1]?.getAttribute("aria-current")).toBe("page");
  expect(links[1]?.getAttribute("href")).toBe("/admin/customers");
  expect(document.title).toBe("Customers · Codomain");
  expect(screen.getByRole("link", { name: "Skip to content" })).toBeTruthy();
  expect(screen.getAllByRole("main")).toHaveLength(1);
});

it("offers appearance, sign out and language in the administration shell", () => {
  const { onSignOut, onLanguageChange } = admin();
  fireEvent.click(
    screen.getAllByRole("button", { name: "Sign out" })[0] as HTMLElement,
  );
  expect(onSignOut).toHaveBeenCalledOnce();
  expect(screen.getAllByLabelText("Appearance").length).toBeGreaterThan(0);
  fireEvent.click(
    screen.getAllByRole("button", { name: "Türkçe" })[0] as HTMLElement,
  );
  expect(onLanguageChange).toHaveBeenCalledWith("tr");
});

it("moves between sections with the mobile picker", () => {
  const navigate = vi.fn();
  admin({ onNavigate: navigate });
  const picker = screen.getByRole("combobox", {
    name: "Section",
  }) as HTMLSelectElement;
  expect(picker.value).toBe("/admin/customers");
  fireEvent.change(picker, { target: { value: "/admin/audit" } });
  expect(navigate).toHaveBeenCalledWith("/admin/audit");
});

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

beforeEach(() => {
  window.localStorage.clear();
  delete document.documentElement.dataset.appearance;
});
afterEach(cleanup);

function customer(props: Partial<Parameters<typeof CustomerShell>[0]> = {}) {
  const onLanguageChange = vi.fn();
  render(
    <PanelIntlProvider>
      <CustomerShell
        current="sites"
        language="en"
        onLanguageChange={onLanguageChange}
        unreadCount={2}
        {...props}
      >
        <h1>Page</h1>
      </CustomerShell>
    </PanelIntlProvider>,
  );
  return { onLanguageChange };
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

it("shows notifications with a plain unread number, and settings", () => {
  customer();
  const account = screen.getByRole("navigation", { name: "Account" });
  const notifications = within(account).getByRole("link", {
    name: /Notifications/,
  });
  expect(notifications.getAttribute("href")).toBe("/account/notifications");
  expect(notifications.textContent).toContain("2 unread notifications");
  const number = notifications.querySelector("[aria-hidden=true]:not(svg)");
  expect(number?.textContent).toBe("2");
  expect(number?.className).toContain("text-primary");
  expect(number?.className).not.toContain("bg-primary");
  expect(
    within(account)
      .getByRole("link", { name: "Settings" })
      .getAttribute("href"),
  ).toBe("/account/settings");
});

it("leaves appearance and sign out to the settings page", () => {
  customer();
  expect(screen.queryByRole("button", { name: "Sign out" })).toBeNull();
  expect(screen.queryByLabelText("Appearance")).toBeNull();
});

it("styles navigation like the design", () => {
  customer({ current: "sites" });
  const links = within(
    screen.getByRole("navigation", { name: "Panel" }),
  ).getAllByRole("link");
  const [overview, sites] = links as [HTMLElement, HTMLElement];
  expect(overview.className).toContain("text-muted");
  expect(overview.className).toContain("hover:text-ink");
  expect(sites.className).toContain("aria-[current=page]:text-ink");
  expect(sites.className).toContain("[&[aria-current=page]_svg]:text-primary");
  const aside = document.querySelector("aside") as HTMLElement;
  expect(aside.className).toContain("bg-bg");
  expect(aside.className).toContain("gap-[26px]");
  expect(aside.className).toContain("pt-[22px]");
  expect(
    document.querySelector("main")?.firstElementChild?.className,
  ).toContain("max-w-[1080px]");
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

it("uses a given page title and shows no dot without unread items", () => {
  customer({ pageTitle: "Atlas Mimarlık", unreadCount: 0 });
  expect(document.title).toBe("Atlas Mimarlık · Codomain");
  expect(document.querySelector("[data-dot]")).toBeNull();
});

it("switches language", () => {
  const { onLanguageChange } = customer();
  const switcher = screen.getAllByRole("group", {
    name: "Language",
  })[0] as HTMLElement;
  fireEvent.click(within(switcher).getByRole("button", { name: "Türkçe" }));
  expect(onLanguageChange).toHaveBeenCalledWith("tr");
});

it("speaks Turkish when the language is Turkish", () => {
  window.localStorage.setItem("codomain-language", "tr");
  customer({ language: "tr" });
  expect(screen.getByRole("navigation", { name: "Panel" })).toBeTruthy();
  expect(screen.getByRole("link", { name: "Genel bakış" })).toBeTruthy();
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

it("offers appearance and sign out as navigation items in the admin shell", () => {
  const { onSignOut, onLanguageChange } = admin();
  const account = screen.getByRole("navigation", {
    name: "Administrator account",
  });
  const [theme, signOut] = within(account).getAllByRole("button");
  expect(theme?.textContent).toBe("Dark appearance");
  expect(signOut?.textContent).toBe("Sign out");
  expect(account.className).toContain("mt-auto");
  fireEvent.click(signOut as HTMLElement);
  expect(onSignOut).toHaveBeenCalledOnce();
  fireEvent.click(
    screen.getAllByRole("button", { name: "Türkçe" })[0] as HTMLElement,
  );
  expect(onLanguageChange).toHaveBeenCalledWith("tr");
});

it("toggles dark and light and can return to the system setting", () => {
  admin();
  const account = () =>
    screen.getByRole("navigation", { name: "Administrator account" });
  expect(
    within(account()).queryByRole("button", { name: "Follow system" }),
  ).toBeNull();
  fireEvent.click(
    within(account()).getByRole("button", { name: "Dark appearance" }),
  );
  expect(document.documentElement.dataset.appearance).toBe("dark");
  expect(window.localStorage.getItem("codomain-appearance")).toBe("dark");
  fireEvent.click(
    within(account()).getByRole("button", { name: "Light appearance" }),
  );
  expect(document.documentElement.dataset.appearance).toBe("light");
  fireEvent.click(
    within(account()).getByRole("button", { name: "Follow system" }),
  );
  expect(document.documentElement.dataset.appearance).toBeUndefined();
  expect(
    within(account()).queryByRole("button", { name: "Follow system" }),
  ).toBeNull();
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

it("names the administration area in the narrow header", () => {
  admin();
  const header = screen.getByRole("banner");
  expect(within(header).getByRole("link").textContent).toBe("Administration");
});

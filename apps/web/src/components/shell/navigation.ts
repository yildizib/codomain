/** The sections of the customer panel and the real routes behind them. */
export const customerNavigation = [
  { key: "overview", href: "/account" },
  { key: "sites", href: "/sites" },
  { key: "assistants", href: "/account/assistants" },
  { key: "usage", href: "/account/usage" },
  { key: "notifications", href: "/account/notifications" },
  { key: "settings", href: "/account/settings" },
] as const;

export type CustomerSection = (typeof customerNavigation)[number]["key"];

/** The sections of the administration area. */
export const adminNavigation = [
  { key: "status", href: "/admin" },
  { key: "customers", href: "/admin/customers" },
  { key: "announcements", href: "/admin/announcements" },
  { key: "email", href: "/admin/email" },
  { key: "limits", href: "/admin/limits" },
  { key: "maintenance", href: "/admin/maintenance" },
  { key: "administrators", href: "/admin/administrators" },
  { key: "audit", href: "/admin/audit" },
] as const;

export type AdminSection = (typeof adminNavigation)[number]["key"];

function within(pathname: string, base: string): boolean {
  return pathname === base || pathname.startsWith(`${base}/`);
}

/** The section a customer path belongs to, if any. */
export function customerSectionFor(
  pathname: string,
): CustomerSection | undefined {
  if (within(pathname, "/sites")) return "sites";
  const nested = customerNavigation.find(
    (item) => item.href !== "/account" && within(pathname, item.href),
  );
  if (nested) return nested.key;
  return pathname === "/account" ? "overview" : undefined;
}

/** The section an administration path belongs to, if any. */
export function adminSectionFor(pathname: string): AdminSection | undefined {
  if (pathname === "/admin") return "status";
  return adminNavigation.find(
    (item) => item.href !== "/admin" && within(pathname, item.href),
  )?.key;
}

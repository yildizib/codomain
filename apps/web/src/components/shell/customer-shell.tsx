"use client";

import {
  Bell,
  ChartColumn,
  Globe,
  House,
  LogOut,
  MessageSquare,
  Settings,
  type LucideIcon,
} from "lucide-react";
import { useTranslations } from "next-intl";
import Link from "next/link";
import type { ReactNode } from "react";
import { cn } from "../../cn";
import type { CustomerLanguage } from "../../customer-language";
import { Button } from "../ui/button";
import { Logo } from "../ui/logo";
import { AppearanceControl } from "./appearance-control";
import { LanguageSwitch } from "./language-switch";
import { customerNavigation, type CustomerSection } from "./navigation";
import { SkipLink } from "./skip-link";
import { usePageTitle } from "./use-page-title";

const icons: Record<CustomerSection, LucideIcon> = {
  overview: House,
  sites: Globe,
  assistants: MessageSquare,
  usage: ChartColumn,
  notifications: Bell,
  settings: Settings,
};

const primary = ["overview", "sites", "assistants", "usage"] as const;
const tabs = ["overview", "sites", "assistants", "usage", "settings"] as const;

const hrefs = Object.fromEntries(
  customerNavigation.map((item) => [item.key, item.href]),
) as Record<CustomerSection, string>;

export type CustomerShellProps = {
  /** The section that is open, marked with `aria-current="page"`. */
  current?: CustomerSection;
  /** Replaces the section name in the page title, for example a site name. */
  pageTitle?: string;
  language: CustomerLanguage;
  onLanguageChange: (language: CustomerLanguage) => void;
  /** Without it no sign out control is shown. */
  onSignOut?: (() => void) | undefined;
  unreadCount?: number;
  children: ReactNode;
};

const itemClass =
  "flex min-h-11 items-center gap-3 rounded-control px-3 text-[15px] font-medium text-ink no-underline hover:bg-soft aria-[current=page]:bg-soft aria-[current=page]:font-semibold";

/** The signed-in frame: sidebar on desktop, top bar and tab bar on mobile. */
export function CustomerShell({
  current,
  pageTitle,
  language,
  onLanguageChange,
  onSignOut,
  unreadCount = 0,
  children,
}: CustomerShellProps) {
  const t = useTranslations("common");
  const section = (key: CustomerSection) => t(`shell.customer.${key}`);
  usePageTitle(pageTitle ?? (current ? section(current) : t("brand")));
  const unread = t("shell.customer.unread", { count: unreadCount });
  const mark = (key: CustomerSection) =>
    key === current ? ({ "aria-current": "page" } as const) : {};
  const signOut = onSignOut && (
    <Button variant="quiet" fullWidth onClick={onSignOut}>
      <LogOut size={20} aria-hidden="true" />
      {t("actions.signOut")}
    </Button>
  );

  return (
    <div className="min-h-dvh bg-bg text-ink desk:grid desk:grid-cols-[232px_1fr]">
      <SkipLink label={t("skipToContent")} />
      <aside className="sticky top-0 hidden h-dvh flex-col gap-4 border-r border-line bg-surface p-4 desk:flex">
        <Link href="/account" className="no-underline">
          <Logo />
        </Link>
        <LanguageSwitch language={language} onChange={onLanguageChange} />
        <nav
          aria-label={t("shell.customer.primaryNavigation")}
          className="flex flex-col gap-1"
        >
          {primary.map((key) => {
            const Icon = icons[key];
            return (
              <Link
                key={key}
                href={hrefs[key]}
                className={itemClass}
                {...mark(key)}
              >
                <Icon size={20} aria-hidden="true" />
                {section(key)}
              </Link>
            );
          })}
        </nav>
        <div className="mt-auto flex flex-col gap-3">
          <nav
            aria-label={t("shell.customer.accountNavigation")}
            className="flex flex-col gap-1"
          >
            <Link
              href={hrefs.notifications}
              className={itemClass}
              {...mark("notifications")}
            >
              <Bell size={20} aria-hidden="true" />
              {section("notifications")}
              {unreadCount > 0 && (
                <>
                  <span
                    aria-hidden="true"
                    className="ml-auto min-w-6 rounded-full bg-primary px-2 text-center text-caption font-semibold text-on-primary"
                  >
                    {unreadCount}
                  </span>
                  <span className="sr-only">{unread}</span>
                </>
              )}
            </Link>
            <Link
              href={hrefs.settings}
              className={itemClass}
              {...mark("settings")}
            >
              <Settings size={20} aria-hidden="true" />
              {section("settings")}
            </Link>
          </nav>
          <AppearanceControl />
          {signOut}
        </div>
      </aside>

      <div className="flex min-w-0 flex-col">
        <header className="sticky top-0 z-10 flex items-center gap-2 border-b border-line bg-surface px-3 py-2 desk:hidden">
          <Link href="/account" className="mr-auto no-underline">
            <Logo />
          </Link>
          <LanguageSwitch
            language={language}
            onChange={onLanguageChange}
            short
          />
          <Link
            href={hrefs.notifications}
            aria-label={
              unreadCount > 0
                ? `${section("notifications")}: ${unread}`
                : section("notifications")
            }
            className="relative inline-grid size-11 place-items-center rounded-control text-ink hover:bg-soft"
          >
            <Bell size={22} aria-hidden="true" />
            {unreadCount > 0 && (
              <span
                data-dot
                aria-hidden="true"
                className="box-content absolute top-2.5 right-2.5 size-[9px] rounded-full border-2 border-surface bg-primary"
              />
            )}
          </Link>
        </header>

        <main
          id="main"
          tabIndex={-1}
          className="min-w-0 flex-1 px-4 py-6 pb-28 desk:px-10 desk:py-8 desk:pb-10"
        >
          {children}
        </main>

        <div className="flex flex-col gap-3 px-4 pb-24 desk:hidden">
          <AppearanceControl />
          {signOut}
        </div>

        <nav
          aria-label={t("shell.customer.mobileNavigation")}
          className="fixed inset-x-0 bottom-0 z-10 grid grid-cols-5 border-t border-line bg-surface pb-[env(safe-area-inset-bottom)] desk:hidden"
        >
          {tabs.map((key) => {
            const Icon = icons[key];
            return (
              <Link
                key={key}
                href={hrefs[key]}
                className={cn(
                  "flex min-h-14 flex-col items-center justify-center gap-0.5 px-1 text-caption font-medium text-muted no-underline aria-[current=page]:font-semibold aria-[current=page]:text-primary",
                )}
                {...mark(key)}
              >
                <Icon size={22} aria-hidden="true" />
                {key === "overview"
                  ? t("shell.customer.overviewShort")
                  : section(key)}
              </Link>
            );
          })}
        </nav>
      </div>
    </div>
  );
}

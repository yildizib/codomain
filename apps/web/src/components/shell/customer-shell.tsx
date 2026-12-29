"use client";

import { useTranslations } from "next-intl";
import Link from "next/link";
import type { ReactNode } from "react";
import type { CustomerLanguage } from "../../customer-language";
import { Logo } from "../ui/logo";
import { LanguageSwitch } from "./language-switch";
import { NavIcon } from "./nav-icon";
import { customerNavigation, type CustomerSection } from "./navigation";
import { SkipLink } from "./skip-link";
import { usePageTitle } from "./use-page-title";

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
  unreadCount?: number;
  children: ReactNode;
};

const itemClass =
  "flex min-h-11 items-center gap-3 rounded-control px-3 font-medium text-muted no-underline hover:bg-soft hover:text-ink aria-[current=page]:bg-soft aria-[current=page]:font-semibold aria-[current=page]:text-ink [&[aria-current=page]_svg]:text-primary";

/**
 * The signed-in frame: sidebar on desktop, top bar and tab bar on mobile.
 * Appearance and sign out are not here; the settings page renders them.
 */
export function CustomerShell({
  current,
  pageTitle,
  language,
  onLanguageChange,
  unreadCount = 0,
  children,
}: CustomerShellProps) {
  const t = useTranslations("common");
  const section = (key: CustomerSection) => t(`shell.customer.${key}`);
  usePageTitle(pageTitle ?? (current ? section(current) : t("brand")));
  const unread = t("shell.customer.unread", { count: unreadCount });
  const mark = (key: CustomerSection) =>
    key === current ? ({ "aria-current": "page" } as const) : {};

  return (
    <div className="flex min-h-dvh flex-col bg-bg text-ink desk:grid desk:grid-cols-[232px_minmax(0,1fr)]">
      <SkipLink label={t("skipToContent")} />
      <aside className="sticky top-0 hidden h-dvh flex-col gap-[26px] overflow-auto border-r border-line bg-bg px-3.5 pt-[22px] pb-4 desk:flex">
        <Link href="/account" className="no-underline">
          <Logo className="px-2.5" />
        </Link>
        <LanguageSwitch language={language} onChange={onLanguageChange} />
        <nav
          aria-label={t("shell.customer.primaryNavigation")}
          className="flex flex-col gap-0.5"
        >
          {primary.map((key) => (
            <Link
              key={key}
              href={hrefs[key]}
              className={itemClass}
              {...mark(key)}
            >
              <NavIcon name={key} />
              {section(key)}
            </Link>
          ))}
        </nav>
        <nav
          aria-label={t("shell.customer.accountNavigation")}
          className="mt-auto flex flex-col gap-0.5"
        >
          <Link
            href={hrefs.notifications}
            className={itemClass}
            {...mark("notifications")}
          >
            <NavIcon name="notifications" />
            <span className="min-w-0 flex-1">{section("notifications")}</span>
            {unreadCount > 0 && (
              <>
                <span
                  aria-hidden="true"
                  className="text-small font-semibold text-primary tabular-nums"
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
            <NavIcon name="settings" />
            {section("settings")}
          </Link>
        </nav>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-10 flex items-center justify-between border-b border-line bg-bg py-2 pr-2 pl-2.5 desk:hidden">
          <Link href="/account" className="no-underline">
            <Logo className="px-1.5" />
          </Link>
          <div className="flex items-center gap-1">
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
              className="relative inline-grid size-11 flex-none place-items-center rounded-control text-ink hover:bg-soft"
            >
              <NavIcon name="notifications" size={22} />
              {unreadCount > 0 && (
                <span
                  data-dot
                  aria-hidden="true"
                  className="box-content absolute top-2.5 right-2.5 size-[9px] rounded-full border-2 border-bg bg-primary"
                />
              )}
            </Link>
          </div>
        </header>

        <main id="main" tabIndex={-1} className="min-w-0 flex-1">
          <div className="mx-auto flex max-w-[1080px] flex-col gap-[26px] px-4 pt-[22px] pb-8 desk:gap-8 desk:px-10 desk:pt-9 desk:pb-[72px]">
            {children}
          </div>
        </main>

        <nav
          aria-label={t("shell.customer.mobileNavigation")}
          className="sticky bottom-0 z-10 grid grid-cols-5 border-t border-line bg-surface px-1 pt-1 pb-1.5 desk:hidden"
        >
          {tabs.map((key) => (
            <Link
              key={key}
              href={hrefs[key]}
              className="flex min-h-[52px] flex-col items-center gap-[3px] rounded-control pt-2 pb-1.5 text-[12px] font-medium text-muted no-underline aria-[current=page]:font-semibold aria-[current=page]:text-ink [&[aria-current=page]_svg]:text-primary"
              {...mark(key)}
            >
              <NavIcon name={key} size={22} />
              {key === "overview"
                ? t("shell.customer.overviewShort")
                : section(key)}
            </Link>
          ))}
        </nav>
      </div>
    </div>
  );
}

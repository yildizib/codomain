"use client";

import { useTranslations } from "next-intl";
import Link from "next/link";
import type { ReactNode } from "react";
import type { CustomerLanguage } from "../../customer-language";
import { Logo } from "../ui/logo";
import { Select } from "../ui/select";
import { LanguageSwitch } from "./language-switch";
import { adminNavigation, type AdminSection } from "./navigation";
import { SkipLink } from "./skip-link";
import { useAppearance } from "./use-appearance";
import { usePageTitle } from "./use-page-title";

export type AdminShellProps = {
  current?: AdminSection;
  pageTitle?: string;
  language: CustomerLanguage;
  onLanguageChange: (language: CustomerLanguage) => void;
  onSignOut?: (() => void) | undefined;
  /** Called with the route chosen in the mobile section picker. */
  onNavigate: (href: string) => void;
  children: ReactNode;
};

const itemClass =
  "flex min-h-11 w-full cursor-pointer items-center rounded-control border-0 bg-transparent px-3 text-left font-medium text-muted no-underline hover:bg-soft hover:text-ink aria-[current=page]:bg-soft aria-[current=page]:font-semibold aria-[current=page]:text-ink";

/** The administration frame: text-only sidebar, a section picker on mobile. */
export function AdminShell({
  current,
  pageTitle,
  language,
  onLanguageChange,
  onSignOut,
  onNavigate,
  children,
}: AdminShellProps) {
  const t = useTranslations("common");
  const section = (key: AdminSection) => t(`shell.admin.${key}`);
  usePageTitle(
    pageTitle ?? (current ? section(current) : t("shell.admin.title")),
  );
  const { choice, dark, choose } = useAppearance();
  const currentHref =
    adminNavigation.find((item) => item.key === current)?.href ?? "";
  const accountItems = (
    <>
      <button
        type="button"
        className={itemClass}
        onClick={() => choose(dark ? "light" : "dark")}
      >
        {dark
          ? t("shell.admin.lightAppearance")
          : t("shell.admin.darkAppearance")}
      </button>
      {choice !== "system" && (
        <button
          type="button"
          className={itemClass}
          onClick={() => choose("system")}
        >
          {t("shell.admin.followSystem")}
        </button>
      )}
      {onSignOut && (
        <button type="button" className={itemClass} onClick={onSignOut}>
          {t("actions.signOut")}
        </button>
      )}
    </>
  );

  return (
    <div className="flex min-h-dvh flex-col bg-bg text-ink desk:grid desk:grid-cols-[232px_minmax(0,1fr)]">
      <SkipLink label={t("skipToContent")} />
      <aside className="sticky top-0 hidden h-dvh flex-col gap-[26px] overflow-auto border-r border-line bg-bg px-3.5 pt-[22px] pb-4 desk:flex">
        <Link href="/admin" className="no-underline">
          <Logo className="px-2.5" subtitle={t("shell.admin.title")} />
        </Link>
        <LanguageSwitch language={language} onChange={onLanguageChange} />
        <nav
          aria-label={t("shell.admin.primaryNavigation")}
          className="flex flex-col gap-0.5"
        >
          {adminNavigation.map((item) => (
            <Link
              key={item.key}
              href={item.href}
              {...(item.key === current
                ? { "aria-current": "page" as const }
                : {})}
              className={itemClass}
            >
              {section(item.key)}
            </Link>
          ))}
        </nav>
        <nav
          aria-label={t("shell.admin.accountNavigation")}
          className="mt-auto flex flex-col gap-0.5"
        >
          {accountItems}
        </nav>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-10 flex items-center justify-between border-b border-line bg-bg py-2 pr-2 pl-2.5 desk:hidden">
          <Link href="/admin" className="flex-none no-underline">
            <Logo
              className="px-1.5 max-[359px]:[&>span]:sr-only"
              wordmark={t("shell.admin.title")}
            />
          </Link>
          <div className="flex min-w-0 items-center gap-1">
            <LanguageSwitch
              language={language}
              onChange={onLanguageChange}
              short
            />
            <Select
              aria-label={t("shell.admin.sectionPicker")}
              value={currentHref}
              onChange={(event) => onNavigate(event.currentTarget.value)}
              className="w-auto min-w-0 max-w-[10.5rem]"
            >
              {currentHref === "" && (
                <option value="">{t("shell.admin.title")}</option>
              )}
              {adminNavigation.map((item) => (
                <option key={item.key} value={item.href}>
                  {section(item.key)}
                </option>
              ))}
            </Select>
          </div>
        </header>
        <main id="main" tabIndex={-1} className="min-w-0 flex-1">
          <div className="mx-auto flex max-w-[1080px] flex-col gap-[26px] px-4 pt-[22px] pb-8 desk:gap-8 desk:px-10 desk:pt-9 desk:pb-[72px]">
            {children}
          </div>
        </main>
        <div
          role="group"
          aria-label={t("shell.admin.accountNavigation")}
          className="flex flex-col gap-0.5 px-3.5 pb-6 desk:hidden"
        >
          {accountItems}
        </div>
      </div>
    </div>
  );
}

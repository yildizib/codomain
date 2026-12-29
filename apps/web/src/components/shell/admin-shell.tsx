"use client";

import { LogOut } from "lucide-react";
import { useTranslations } from "next-intl";
import Link from "next/link";
import type { ReactNode } from "react";
import type { CustomerLanguage } from "../../customer-language";
import { Button } from "../ui/button";
import { Logo } from "../ui/logo";
import { Select } from "../ui/select";
import { AppearanceControl } from "./appearance-control";
import { LanguageSwitch } from "./language-switch";
import { adminNavigation, type AdminSection } from "./navigation";
import { SkipLink } from "./skip-link";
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
  const currentHref =
    adminNavigation.find((item) => item.key === current)?.href ?? "";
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
        <Link href="/admin" className="no-underline">
          <Logo subtitle={t("shell.admin.title")} />
        </Link>
        <LanguageSwitch language={language} onChange={onLanguageChange} />
        <nav
          aria-label={t("shell.admin.primaryNavigation")}
          className="flex flex-col gap-1"
        >
          {adminNavigation.map((item) => (
            <Link
              key={item.key}
              href={item.href}
              {...(item.key === current
                ? { "aria-current": "page" as const }
                : {})}
              className="flex min-h-11 items-center rounded-control px-3 text-[15px] font-medium text-ink no-underline hover:bg-soft aria-[current=page]:bg-soft aria-[current=page]:font-semibold"
            >
              {section(item.key)}
            </Link>
          ))}
        </nav>
        <div
          role="group"
          aria-label={t("shell.admin.accountNavigation")}
          className="mt-auto flex flex-col gap-3"
        >
          <AppearanceControl />
          {signOut}
        </div>
      </aside>

      <div className="flex min-w-0 flex-col">
        <header className="sticky top-0 z-10 flex items-center gap-2 border-b border-line bg-surface px-3 py-2 desk:hidden">
          <Link href="/admin" className="mr-auto no-underline">
            <Logo hideWordmark />
          </Link>
          <Select
            aria-label={t("shell.admin.sectionPicker")}
            value={currentHref}
            onChange={(event) => onNavigate(event.currentTarget.value)}
            className="max-w-[11rem]"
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
          <LanguageSwitch
            language={language}
            onChange={onLanguageChange}
            short
          />
        </header>
        <main
          id="main"
          tabIndex={-1}
          className="min-w-0 flex-1 px-4 py-6 desk:px-10 desk:py-8"
        >
          {children}
        </main>
        <div className="flex flex-col gap-3 px-4 pb-8 desk:hidden">
          <AppearanceControl />
          {signOut}
        </div>
      </div>
    </div>
  );
}

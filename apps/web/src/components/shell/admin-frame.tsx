"use client";

import { useRouter } from "next/navigation";
import type { ReactNode } from "react";
import {
  rememberCustomerLanguage,
  useLanguageValue,
} from "../../customer-language";
import { useAdminSession } from "../../session/use-admin-session";
import { AdminShell } from "./admin-shell";
import { FrameState } from "./frame-states";
import type { AdminSection } from "./navigation";

/** Session guard plus shell for an administration page. */
export function AdminFrame({
  section,
  pageTitle,
  guard = true,
  children,
}: {
  section: AdminSection;
  pageTitle?: string;
  guard?: boolean;
  children: ReactNode;
}) {
  const { state, signOut, reload } = useAdminSession();
  const language = useLanguageValue();
  const router = useRouter();
  const ready = state.status === "ready";
  if (guard && state.status !== "ready") {
    return (
      <FrameState kind={state.status} signInHref="/admin" onRetry={reload} />
    );
  }
  return (
    <AdminShell
      current={section}
      {...(pageTitle ? { pageTitle } : {})}
      language={language}
      onLanguageChange={rememberCustomerLanguage}
      onSignOut={ready ? () => void signOut().catch(() => reload()) : undefined}
      onNavigate={(href) => router.push(href)}
    >
      {children}
    </AdminShell>
  );
}

"use client";

import { useRouter } from "next/navigation";
import type { ReactNode } from "react";
import {
  rememberCustomerLanguage,
  useLanguageValue,
} from "../../src/customer-language";
import { AdminShell } from "../../src/components/shell/admin-shell";
import { FrameState } from "../../src/components/shell/frame-states";
import type { AdminSection } from "../../src/components/shell/navigation";
import { useAdminSession } from "../../src/session/use-admin-session";
import { SupportGate } from "./support";

/**
 * The administration shell with its sign-in guard and support-session gate.
 * The status page passes `signIn` so it can show the sign-in form itself.
 */
export function AdminPage({
  section,
  signIn,
  children,
}: {
  section: AdminSection;
  /** Shown instead of the "sign in" notice when nobody is signed in. */
  signIn?: (onSignedIn: () => void) => ReactNode;
  children: ReactNode;
}) {
  const { state, signOut, reload } = useAdminSession();
  const language = useLanguageValue();
  const router = useRouter();
  if (state.status === "anonymous" && signIn) return signIn(reload);
  if (state.status !== "ready")
    return (
      <FrameState kind={state.status} signInHref="/admin" onRetry={reload} />
    );
  return (
    <AdminShell
      current={section}
      language={language}
      onLanguageChange={rememberCustomerLanguage}
      onSignOut={() => void signOut().catch(() => reload())}
      onNavigate={(href) => router.push(href)}
    >
      <SupportGate>{children}</SupportGate>
    </AdminShell>
  );
}

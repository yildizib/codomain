"use client";

import { useState, type ReactNode } from "react";
import { useAccountLanguage } from "../../customer-language";
import { CustomerLive } from "../../../app/account/customer-live";
import { useCustomerSession } from "../../session/use-customer-session";
import { CustomerShell } from "./customer-shell";
import { FrameState } from "./frame-states";
import type { CustomerSection } from "./navigation";

export type CustomerPageSession = {
  csrfToken: string;
  /** Ends the session on the server; the frame then shows the sign-in link. */
  signOut: () => Promise<void>;
};

/**
 * Session guard plus shell for a customer page. Anonymous visitors are sent
 * to the sign-in page. `guard={false}` keeps a page that handles its own
 * sign-in (today's pages) visible at all times.
 */
export function CustomerFrame({
  section,
  pageTitle,
  guard = true,
  children,
}: {
  section: CustomerSection;
  pageTitle?: string;
  guard?: boolean;
  children: ReactNode | ((session: CustomerPageSession) => ReactNode);
}) {
  const { state, signOut, reload } = useCustomerSession();
  const [unread, setUnread] = useState(0);
  const [language, changeLanguage] = useAccountLanguage(
    state.status === "ready" ? state.csrfToken : undefined,
  );
  if (guard && state.status !== "ready") {
    return (
      <FrameState kind={state.status} signInHref="/account" onRetry={reload} />
    );
  }
  const content =
    typeof children === "function"
      ? state.status === "ready"
        ? children({ csrfToken: state.csrfToken, signOut })
        : null
      : children;
  return (
    <CustomerShell
      current={section}
      {...(pageTitle ? { pageTitle } : {})}
      language={language}
      onLanguageChange={changeLanguage}
      unreadCount={unread}
    >
      {state.status === "ready" ? (
        // A new token can mean another customer: start the page again.
        <CustomerLive
          key={state.csrfToken}
          csrfToken={state.csrfToken}
          onUnread={setUnread}
        >
          {content}
        </CustomerLive>
      ) : (
        content
      )}
    </CustomerShell>
  );
}

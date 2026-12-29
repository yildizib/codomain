"use client";

import { useTranslations } from "next-intl";
import { useEffect, useState, type ReactNode } from "react";
import { AppearanceControl } from "../../../src/components/shell/appearance-control";
import { CustomerFrame } from "../../../src/components/shell/customer-frame";
import { Button } from "../../../src/components/ui/button";
import { Notice } from "../../../src/components/ui/notice";
import { PageHeader } from "../../../src/components/ui/page-header";
import { cn } from "../../../src/cn";
import { CustomerProfile } from "../customer-profile";
import { NotificationPreferences } from "../notification-preferences";
import { OwnerExports } from "../owner-exports";
import { OwnerPrivacy } from "../owner-privacy";
import { SecuritySettings } from "../security-settings";
import { isReadOnly, usePrivacyStatus } from "./privacy-status";

const sections = ["profile", "security", "notifications", "data"] as const;
type Section = (typeof sections)[number];

const fromHash = (): Section =>
  sections.find((name) => `#${name}` === window.location.hash) ?? "profile";

function SettingsScreen({
  csrfToken,
  signOut,
}: {
  csrfToken: string;
  signOut: () => Promise<void>;
}) {
  const t = useTranslations("settings");
  const [section, setSection] = useState<Section>("profile");
  const [status, setStatus] = usePrivacyStatus();
  const [signOutFailed, setSignOutFailed] = useState(false);
  const readOnly = Boolean(status) && isReadOnly(status);
  useEffect(() => {
    setSection(fromHash());
    const onHash = () => setSection(fromHash());
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);

  const locked = (content: ReactNode) =>
    readOnly ? <Notice tone="info">{t("readOnly")}</Notice> : content;

  return (
    <div className="grid grid-cols-1 gap-6">
      <PageHeader title={t("title")} />
      <div className="grid grid-cols-1 gap-6 desk:grid-cols-[220px_minmax(0,1fr)] desk:gap-10">
        <nav aria-label={t("nav.label")}>
          <ul className="m-0 flex list-none gap-2 overflow-x-auto p-0 [scrollbar-width:none] desk:flex-col desk:gap-1">
            {sections.map((name) => (
              <li key={name} className="flex-none">
                <button
                  type="button"
                  aria-current={section === name ? "page" : undefined}
                  onClick={() => {
                    setSection(name);
                    window.history.replaceState(null, "", `#${name}`);
                  }}
                  className={cn(
                    "min-h-11 w-full cursor-pointer whitespace-nowrap rounded-control border border-transparent px-4 text-left font-semibold text-muted hover:bg-soft hover:text-ink",
                    section === name && "bg-soft text-ink",
                  )}
                >
                  {t(`nav.${name}`)}
                </button>
              </li>
            ))}
          </ul>
        </nav>
        <div className="flex max-w-[560px] flex-col gap-8">
          {section === "profile" && (
            <section
              aria-labelledby="settings-profile"
              className="flex flex-col gap-4"
            >
              <h2 id="settings-profile" className="text-h3">
                {t("profile.title")}
              </h2>
              <CustomerProfile csrfToken={csrfToken} />
              <div className="flex flex-col gap-1.5">
                <span aria-hidden="true" className="font-semibold">
                  {t("profile.appearance")}
                </span>
                <AppearanceControl />
              </div>
              <div className="flex flex-wrap gap-3">
                <Button asChild>
                  <a href="/account#customer-onboarding">
                    {t("profile.guide")}
                  </a>
                </Button>
                <Button
                  variant="quiet"
                  onClick={() => {
                    setSignOutFailed(false);
                    void signOut().catch(() => setSignOutFailed(true));
                  }}
                >
                  {t("profile.signOut")}
                </Button>
              </div>
              {signOutFailed && (
                <Notice tone="danger">{t("profile.signOutFailed")}</Notice>
              )}
            </section>
          )}
          {section === "security" &&
            locked(
              <SecuritySettings
                csrfToken={csrfToken}
                refresh={0}
                onSignedOut={() => window.location.reload()}
              />,
            )}
          {section === "notifications" &&
            locked(<NotificationPreferences csrfToken={csrfToken} />)}
          {section === "data" && (
            <>
              <OwnerExports csrfToken={csrfToken} />
              <OwnerPrivacy csrfToken={csrfToken} onStatus={setStatus} />
            </>
          )}
        </div>
      </div>
    </div>
  );
}

export default function SettingsPage() {
  return (
    <CustomerFrame section="settings">
      {({ csrfToken, signOut }) => (
        <SettingsScreen csrfToken={csrfToken} signOut={signOut} />
      )}
    </CustomerFrame>
  );
}

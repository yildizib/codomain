"use client";

import { useTranslations } from "next-intl";
import type { ReactNode } from "react";
import { CustomerFrame } from "../../src/components/shell/customer-frame";
import { Notice } from "../../src/components/ui/notice";
import type { CustomerLanguage } from "../../src/customer-language";
import { CustomerOnboarding } from "./customer-onboarding";
import { CustomerOverview } from "./customer-overview";

export type Restriction = "none" | "unknown" | "suspended" | "deletion";

/** The signed-in start page: guide while it is active, then the overview. */
export function CustomerHome({
  language,
  csrfToken,
  refresh,
  restriction,
  notice,
}: {
  language: CustomerLanguage;
  csrfToken: string;
  refresh: number;
  /** Suspended and deletion-pending accounts only read. */
  restriction: Restriction;
  notice: string;
}) {
  const t = useTranslations("auth");
  const page = (banner: ReactNode) => (
    <CustomerFrame section="overview" guard={false}>
      {notice && <Notice>{notice}</Notice>}
      {restriction === "suspended" && (
        <Notice>{t("restricted.suspended")}</Notice>
      )}
      {restriction === "deletion" && (
        <Notice>{t("restricted.deletion")}</Notice>
      )}
      {banner}
      <CustomerOverview
        key={`overview:${csrfToken}`}
        language={language}
        refresh={refresh}
      />
    </CustomerFrame>
  );
  // Only an unrestricted account is guided; the others never see the guide.
  if (restriction !== "none") return page(null);
  return (
    <CustomerOnboarding
      key={`guide:${csrfToken}`}
      csrfToken={csrfToken}
      language={language}
      overview={page}
    />
  );
}

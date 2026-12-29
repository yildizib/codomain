"use client";

import { useTranslations } from "next-intl";
import { PageHeader } from "../../../src/components/ui/page-header";
import { StorageCard, TrafficCard } from "./overview-cards";
import { UsageQueryProvider } from "./query-provider";
import { Visits } from "./visits";

export default function UsagePage() {
  const t = useTranslations("usage");
  return (
    <UsageQueryProvider>
      <PageHeader title={t("title")} />
      <div className="grid grid-cols-1 items-start gap-[26px] desk:grid-cols-2 desk:gap-8">
        <TrafficCard />
        <StorageCard />
      </div>
      <Visits />
    </UsageQueryProvider>
  );
}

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
      <div className="grid grid-cols-1 gap-6">
        <PageHeader title={t("title")} />
        <div className="grid grid-cols-1 gap-6 desk:grid-cols-2">
          <TrafficCard />
          <StorageCard />
        </div>
        <Visits />
      </div>
    </UsageQueryProvider>
  );
}

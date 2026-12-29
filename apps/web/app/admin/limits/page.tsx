"use client";

import { useTranslations } from "next-intl";
import { PageHeader } from "../../../src/components/ui/page-header";
import { AdminPage } from "../admin-page";
import { Limits } from "../limits";
import { NotificationRetention } from "../notification-retention";
export default function AdminLimitsPage() {
  const t = useTranslations("common.shell.admin");
  return (
    <AdminPage section="limits">
      <PageHeader title={t("limits")} />
      <Limits />
      <NotificationRetention />
    </AdminPage>
  );
}

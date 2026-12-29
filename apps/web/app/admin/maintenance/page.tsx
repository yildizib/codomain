"use client";

import { useTranslations } from "next-intl";
import { PageHeader } from "../../../src/components/ui/page-header";
import { AdminPage } from "../admin-page";
import { AdministrativeActions } from "../administrative-actions";
import { Maintenance } from "../maintenance";
export default function AdminMaintenancePage() {
  const t = useTranslations("common.shell.admin");
  return (
    <AdminPage section="maintenance">
      <PageHeader title={t("maintenance")} />
      <Maintenance />
      <AdministrativeActions platformOnly />
    </AdminPage>
  );
}

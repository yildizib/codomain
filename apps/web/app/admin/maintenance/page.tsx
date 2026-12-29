"use client";

import { useTranslations } from "next-intl";
import { PageHeader } from "../../../src/components/ui/page-header";
import { AdminPage } from "../admin-page";
import { AdministrativeActions } from "../administrative-actions";
import { Maintenance } from "../maintenance";
import { useAdminText } from "../use-admin-text";
export default function AdminMaintenancePage() {
  const t = useTranslations("common.shell.admin");
  const text = useAdminText("maintenance");
  return (
    <AdminPage section="maintenance">
      <PageHeader title={t("maintenance")} description={text.description} />
      <Maintenance />
      <AdministrativeActions platformOnly />
    </AdminPage>
  );
}

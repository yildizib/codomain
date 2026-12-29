"use client";

import { useTranslations } from "next-intl";
import { PageHeader } from "../../../src/components/ui/page-header";
import { AdminPage } from "../admin-page";
import { Administrators } from "../administrators";
export default function AdminAdministratorsPage() {
  const t = useTranslations("common.shell.admin");
  return (
    <AdminPage section="administrators">
      <PageHeader title={t("administrators")} />
      <Administrators />
    </AdminPage>
  );
}

"use client";

import { useTranslations } from "next-intl";
import { AdminFrame } from "../../../src/components/shell/admin-frame";

export default function AdminMaintenancePage() {
  const t = useTranslations("common.shell.admin");
  return (
    <AdminFrame section="maintenance">
      <h1>{t("maintenance")}</h1>
    </AdminFrame>
  );
}

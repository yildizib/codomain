"use client";

import { useTranslations } from "next-intl";
import { AdminFrame } from "../../../src/components/shell/admin-frame";

export default function AdminAdministratorsPage() {
  const t = useTranslations("common.shell.admin");
  return (
    <AdminFrame section="administrators">
      <h1>{t("administrators")}</h1>
    </AdminFrame>
  );
}

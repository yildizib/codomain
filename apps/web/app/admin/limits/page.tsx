"use client";

import { useTranslations } from "next-intl";
import { AdminFrame } from "../../../src/components/shell/admin-frame";

export default function AdminLimitsPage() {
  const t = useTranslations("common.shell.admin");
  return (
    <AdminFrame section="limits">
      <h1>{t("limits")}</h1>
    </AdminFrame>
  );
}

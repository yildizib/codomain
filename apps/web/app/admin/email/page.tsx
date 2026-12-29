"use client";

import { useTranslations } from "next-intl";
import { AdminFrame } from "../../../src/components/shell/admin-frame";

export default function AdminEmailPage() {
  const t = useTranslations("common.shell.admin");
  return (
    <AdminFrame section="email">
      <h1>{t("email")}</h1>
    </AdminFrame>
  );
}

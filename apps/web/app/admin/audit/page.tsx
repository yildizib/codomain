"use client";

import { useTranslations } from "next-intl";
import { AdminFrame } from "../../../src/components/shell/admin-frame";

export default function AdminAuditPage() {
  const t = useTranslations("common.shell.admin");
  return (
    <AdminFrame section="audit">
      <h1>{t("audit")}</h1>
    </AdminFrame>
  );
}

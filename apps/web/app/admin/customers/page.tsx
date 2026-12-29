"use client";

import { useTranslations } from "next-intl";
import { AdminFrame } from "../../../src/components/shell/admin-frame";

export default function AdminCustomersPage() {
  const t = useTranslations("common.shell.admin");
  return (
    <AdminFrame section="customers">
      <h1>{t("customers")}</h1>
    </AdminFrame>
  );
}

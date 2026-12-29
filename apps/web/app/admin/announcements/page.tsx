"use client";

import { useTranslations } from "next-intl";
import { AdminFrame } from "../../../src/components/shell/admin-frame";

export default function AdminAnnouncementsPage() {
  const t = useTranslations("common.shell.admin");
  return (
    <AdminFrame section="announcements">
      <h1>{t("announcements")}</h1>
    </AdminFrame>
  );
}

"use client";

import { useTranslations } from "next-intl";
import { PageHeader } from "../../../src/components/ui/page-header";
import { AdminPage } from "../admin-page";
import { AnnouncementDrafts } from "../announcement-drafts";
export default function AdminAnnouncementsPage() {
  const t = useTranslations("common.shell.admin");
  return (
    <AdminPage section="announcements">
      <PageHeader title={t("announcements")} />
      <AnnouncementDrafts />
    </AdminPage>
  );
}

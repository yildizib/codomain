"use client";

import { useTranslations } from "next-intl";
import { PageHeader } from "../../../src/components/ui/page-header";
import { AdminPage } from "../admin-page";
import { MailDelivery } from "../mail-delivery";
import { MailTemplates } from "../mail-templates";
import { SmtpSettings } from "../smtp-settings";
export default function AdminEmailPage() {
  const t = useTranslations("common.shell.admin");
  return (
    <AdminPage section="email">
      <PageHeader title={t("email")} />
      <SmtpSettings />
      <MailDelivery />
      <MailTemplates />
    </AdminPage>
  );
}

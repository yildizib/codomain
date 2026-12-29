"use client";

import { useTranslations } from "next-intl";
import { CustomerFrame } from "../../../src/components/shell/customer-frame";

export default function NotificationsPage() {
  const t = useTranslations("common.shell.customer");
  return (
    <CustomerFrame section="notifications">
      <h1>{t("notifications")}</h1>
    </CustomerFrame>
  );
}

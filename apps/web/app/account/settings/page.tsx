"use client";

import { useTranslations } from "next-intl";
import { CustomerFrame } from "../../../src/components/shell/customer-frame";

export default function SettingsPage() {
  const t = useTranslations("common.shell.customer");
  return (
    <CustomerFrame section="settings">
      <h1>{t("settings")}</h1>
    </CustomerFrame>
  );
}

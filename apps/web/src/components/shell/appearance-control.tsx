"use client";

import { useTranslations } from "next-intl";
import { AppearanceSelect } from "../appearance-select";

export function AppearanceControl({ className }: { className?: string }) {
  const t = useTranslations("common.appearance");
  return (
    <AppearanceSelect
      label={t("label")}
      options={{ system: t("system"), light: t("light"), dark: t("dark") }}
      {...(className ? { className } : {})}
    />
  );
}

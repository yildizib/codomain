"use client";

import { useTranslations } from "next-intl";
import type { CustomerLanguage } from "../../customer-language";
import { SegmentedControl } from "../ui/segmented-control";

/** Türkçe / English, either full words or the short TR / EN codes. */
export function LanguageSwitch({
  language,
  onChange,
  short = false,
  className,
}: {
  language: CustomerLanguage;
  onChange: (language: CustomerLanguage) => void;
  short?: boolean;
  className?: string;
}) {
  const t = useTranslations("common");
  return (
    <SegmentedControl
      label={t("language")}
      value={language}
      fullWidth={!short}
      {...(className ? { className } : {})}
      onChange={onChange}
      options={[
        {
          value: "tr",
          label: short ? "TR" : t("languages.tr"),
          name: t("languages.tr"),
          lang: "tr",
        },
        {
          value: "en",
          label: short ? "EN" : t("languages.en"),
          name: t("languages.en"),
          lang: "en",
        },
      ]}
    />
  );
}

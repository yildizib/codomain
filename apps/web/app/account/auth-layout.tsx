"use client";

import { useTranslations } from "next-intl";
import type { ReactNode } from "react";
import { Logo } from "../../src/components/ui/logo";
import { SegmentedControl } from "../../src/components/ui/segmented-control";
import {
  rememberCustomerLanguage,
  type CustomerLanguage,
} from "../../src/customer-language";

/** The signed-out frame: form on the left, the brand poster on the right. */
export function AuthLayout({
  language,
  children,
}: {
  language: CustomerLanguage;
  children: ReactNode;
}) {
  const t = useTranslations("auth");
  return (
    <div>
      <main
        id="main"
        lang={language}
        className="grid min-h-dvh grid-cols-1 bg-bg desk:grid-cols-2"
      >
        <div className="flex min-h-dvh flex-col gap-10 px-5 pt-5 pb-8 desk:px-10 desk:py-8">
          <div className="flex items-center justify-between gap-3">
            <Logo />
            <SegmentedControl
              label={t("language")}
              value={language}
              options={[
                { value: "tr", label: "TR", name: "Türkçe", lang: "tr" },
                { value: "en", label: "EN", name: "English", lang: "en" },
              ]}
              onChange={rememberCustomerLanguage}
            />
          </div>
          <div className="mx-auto mb-auto flex w-full max-w-[380px] flex-col gap-[18px] desk:my-auto">
            {children}
          </div>
        </div>
        <div
          aria-hidden="true"
          className="relative hidden items-end overflow-hidden bg-[#0f5138] p-12 text-white desk:flex"
        >
          <svg
            viewBox="0 0 32 32"
            fill="none"
            className="absolute -top-[150px] -right-[250px] size-[820px] text-[#2b7354]"
          >
            <path
              d="M14 4.5H8a3.5 3.5 0 00-3.5 3.5V24a3.5 3.5 0 003.5 3.5h6"
              transform="translate(1.5 0)"
              stroke="currentColor"
              strokeWidth="3"
            />
            <path
              d="M17 3h2a10 10 0 0110 10v11a5 5 0 01-5 5h-7z"
              fill="currentColor"
            />
          </svg>
          <p className="relative max-w-[12em] text-[38px] leading-[1.12] font-semibold tracking-[-0.025em]">
            {t("poster")}
          </p>
        </div>
      </main>
    </div>
  );
}

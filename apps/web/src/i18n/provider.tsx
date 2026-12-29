"use client";

import { NextIntlClientProvider } from "next-intl";
import { usePathname } from "next/navigation";
import { useEffect, type ReactNode } from "react";
import { useLanguageValue } from "../customer-language";
import { messagesFor } from "./messages";

/**
 * Gives every client component `useTranslations`. The language comes from the
 * existing sources (saved choice, account language, browser) and is always
 * Turkish on the `/tr` landing page. No locale prefix is added to URLs.
 */
export function PanelIntlProvider({ children }: { children: ReactNode }) {
  const saved = useLanguageValue();
  const language = usePathname() === "/tr" ? "tr" : saved;
  useEffect(() => {
    document.documentElement.lang = language;
  }, [language]);
  return (
    <NextIntlClientProvider
      locale={language}
      messages={messagesFor(language)}
      getMessageFallback={({ namespace, key }) =>
        namespace ? `${namespace}.${key}` : key
      }
      onError={() => undefined}
    >
      {children}
    </NextIntlClientProvider>
  );
}

"use client";

import { useEffect, useState } from "react";
import { createPanelApi } from "./api-client";

export type CustomerLanguage = "en" | "tr";
const languageKey = "codomain-language";
const api = createPanelApi();
export const customerProfileRoute = "/api/v1/account/profile";

export function readCustomerLanguage(): CustomerLanguage {
  const saved = window.localStorage.getItem(languageKey);
  if (saved === "en" || saved === "tr") return saved;
  for (const language of window.navigator.languages) {
    const base = language.toLowerCase().split("-")[0];
    if (base === "en" || base === "tr") return base;
  }
  return "en";
}

export function rememberCustomerLanguage(language: CustomerLanguage) {
  window.localStorage.setItem(languageKey, language);
}

export function useCustomerLanguage() {
  const [language, setLanguage] = useState<CustomerLanguage>("en");
  useEffect(() => {
    const request = new AbortController();
    setLanguage(readCustomerLanguage());
    void api.GET(customerProfileRoute, { signal: request.signal }).then(
      ({ data }) => {
        if (
          !request.signal.aborted &&
          (data?.language === "en" || data?.language === "tr")
        ) {
          setLanguage(data.language);
        }
      },
      () => {
        /* The browser preference remains available if the profile cannot load. */
      },
    );
    return () => request.abort();
  }, []);
  function update(next: CustomerLanguage) {
    rememberCustomerLanguage(next);
    setLanguage(next);
  }
  return [language, update] as const;
}

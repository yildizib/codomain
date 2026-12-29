"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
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

const changeEvent = "codomain-language-change";

/** Save the language and tell every reader on the page. */
export function rememberCustomerLanguage(language: CustomerLanguage) {
  window.localStorage.setItem(languageKey, language);
  window.dispatchEvent(new window.Event(changeEvent));
}

function subscribe(onChange: () => void) {
  window.addEventListener(changeEvent, onChange);
  window.addEventListener("storage", onChange);
  return () => {
    window.removeEventListener(changeEvent, onChange);
    window.removeEventListener("storage", onChange);
  };
}

/** The current language without a profile request (browser-side source). */
export function useLanguageValue(): CustomerLanguage {
  return useSyncExternalStore(subscribe, readCustomerLanguage, () => "en");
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
          rememberCustomerLanguage(data.language);
          setLanguage(data.language);
        }
      },
      () => {
        /* The browser preference remains available if the profile cannot load. */
      },
    );
    const follow = () => setLanguage(readCustomerLanguage());
    window.addEventListener(changeEvent, follow);
    return () => {
      request.abort();
      window.removeEventListener(changeEvent, follow);
    };
  }, []);
  function update(next: CustomerLanguage) {
    rememberCustomerLanguage(next);
    setLanguage(next);
  }
  return [language, update] as const;
}

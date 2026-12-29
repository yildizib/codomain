"use client";

import { useEffect, useSyncExternalStore } from "react";
import { createPanelApi } from "./api-client";
import { readChoice, saveChoice } from "./saved-choice";

export type CustomerLanguage = "en" | "tr";
const languageKey = "codomain-language";
const api = createPanelApi();
export const customerProfileRoute = "/api/v1/account/profile";

export function readCustomerLanguage(): CustomerLanguage {
  const saved = readChoice(languageKey);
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
  saveChoice(languageKey, language);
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

/**
 * The language of a signed-in customer: the one saved on the account replaces
 * the browser's, and a new choice is saved on the account. Without a session
 * only the browser remembers it.
 */
export function useAccountLanguage(csrfToken: string | undefined) {
  const language = useLanguageValue();
  useEffect(() => {
    if (!csrfToken) return;
    const request = new AbortController();
    const before = readCustomerLanguage();
    void api.GET(customerProfileRoute, { signal: request.signal }).then(
      ({ data }) => {
        // A choice made while this was loading is newer than the answer.
        if (request.signal.aborted || readCustomerLanguage() !== before) return;
        if (data?.language === "en" || data?.language === "tr")
          rememberCustomerLanguage(data.language);
      },
      () => {
        /* The browser preference remains available if the profile cannot load. */
      },
    );
    return () => request.abort();
  }, [csrfToken]);
  function change(next: CustomerLanguage) {
    rememberCustomerLanguage(next);
    if (!csrfToken) return;
    void api
      .POST(customerProfileRoute, {
        body: { language: next },
        headers: { "X-CSRF-Token": csrfToken },
      })
      .catch(() => {
        /* The choice still applies in this browser. */
      });
  }
  return [language, change] as const;
}

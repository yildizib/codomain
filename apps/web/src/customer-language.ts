"use client";

import { useEffect, useState } from "react";

export type CustomerLanguage = "en" | "tr";
const languageKey = "codomain-language";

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
  useEffect(() => setLanguage(readCustomerLanguage()), []);
  function update(next: CustomerLanguage) {
    rememberCustomerLanguage(next);
    setLanguage(next);
  }
  return [language, update] as const;
}

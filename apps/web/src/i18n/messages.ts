import type { AbstractIntlMessages } from "next-intl";
import enAdmin from "../../../../locales/en/admin.json";
import enAssistants from "../../../../locales/en/assistants.json";
import enAuth from "../../../../locales/en/auth.json";
import enCommon from "../../../../locales/en/common.json";
import enErrors from "../../../../locales/en/errors.json";
import enLanding from "../../../../locales/en/landing.json";
import enNotifications from "../../../../locales/en/notifications.json";
import enOnboarding from "../../../../locales/en/onboarding.json";
import enOverview from "../../../../locales/en/overview.json";
import enSettings from "../../../../locales/en/settings.json";
import enSiteDetail from "../../../../locales/en/site-detail.json";
import enSites from "../../../../locales/en/sites.json";
import enUsage from "../../../../locales/en/usage.json";
import trAdmin from "../../../../locales/tr/admin.json";
import trAssistants from "../../../../locales/tr/assistants.json";
import trAuth from "../../../../locales/tr/auth.json";
import trCommon from "../../../../locales/tr/common.json";
import trErrors from "../../../../locales/tr/errors.json";
import trLanding from "../../../../locales/tr/landing.json";
import trNotifications from "../../../../locales/tr/notifications.json";
import trOnboarding from "../../../../locales/tr/onboarding.json";
import trOverview from "../../../../locales/tr/overview.json";
import trSettings from "../../../../locales/tr/settings.json";
import trSiteDetail from "../../../../locales/tr/site-detail.json";
import trSites from "../../../../locales/tr/sites.json";
import trUsage from "../../../../locales/tr/usage.json";

/** One message file per area under `locales/{en,tr}/`, one namespace each. */
export const messageAreas = [
  "common",
  "landing",
  "auth",
  "onboarding",
  "overview",
  "sites",
  "site-detail",
  "assistants",
  "usage",
  "notifications",
  "settings",
  "admin",
] as const;

export type PanelLanguage = "en" | "tr";

const english = {
  common: enCommon,
  landing: enLanding,
  auth: enAuth,
  onboarding: enOnboarding,
  overview: enOverview,
  sites: enSites,
  "site-detail": enSiteDetail,
  assistants: enAssistants,
  usage: enUsage,
  notifications: enNotifications,
  settings: enSettings,
  admin: enAdmin,
  errors: enErrors,
};

const turkish = {
  common: trCommon,
  landing: trLanding,
  auth: trAuth,
  onboarding: trOnboarding,
  overview: trOverview,
  sites: trSites,
  "site-detail": trSiteDetail,
  assistants: trAssistants,
  usage: trUsage,
  notifications: trNotifications,
  settings: trSettings,
  admin: trAdmin,
  errors: trErrors,
};

const isTree = (value: unknown): value is AbstractIntlMessages =>
  typeof value === "object" && value !== null;

/** Deep merge: every key missing from `override` is taken from `base`. */
export function withFallback(
  base: AbstractIntlMessages,
  override: AbstractIntlMessages,
): AbstractIntlMessages {
  const merged: AbstractIntlMessages = { ...base };
  for (const [key, value] of Object.entries(override)) {
    const original = base[key];
    merged[key] =
      isTree(value) && isTree(original) ? withFallback(original, value) : value;
  }
  return merged;
}

const cache = new Map<PanelLanguage, AbstractIntlMessages>();

/** All messages of a language, with English filling any gap. */
export function messagesFor(language: PanelLanguage): AbstractIntlMessages {
  const cached = cache.get(language);
  if (cached) return cached;
  const messages = language === "en" ? english : withFallback(english, turkish);
  cache.set(language, messages);
  return messages;
}

declare module "next-intl" {
  interface AppConfig {
    Messages: typeof english;
  }
}

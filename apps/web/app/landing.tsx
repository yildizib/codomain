"use client";

import { NextIntlClientProvider, useTranslations } from "next-intl";
import Link from "next/link";
import { useState, type ReactNode } from "react";
import { cn } from "../src/cn";
import { Button } from "../src/components/ui/button";
import { Logo } from "../src/components/ui/logo";
import { StatusMark } from "../src/components/ui/status-mark";
import { SiteArt, type ArtStage, type ArtText } from "./landing-art";
import { rememberCustomerLanguage } from "../src/customer-language";
import { messagesFor } from "../src/i18n/messages";

type Locale = "en" | "tr";
const steps = ["one", "two", "three", "four"] as const;
const problems = ["1", "2", "3", "4"] as const;
const questions = ["1", "2", "3", "4"] as const;
const tabs = ["ask", "show", "publish", "back"] as const;
type Tab = (typeof tabs)[number];

/** The route decides the language: "/" is English and "/tr" is Turkish. */
export function Landing({ locale }: { locale: Locale }) {
  return (
    <NextIntlClientProvider
      locale={locale}
      messages={messagesFor(locale)}
      onError={() => undefined}
    >
      <LandingPage locale={locale} />
    </NextIntlClientProvider>
  );
}

function H2({
  children,
  id,
  className,
}: {
  children: ReactNode;
  id?: string;
  className?: string;
}) {
  return (
    <h2
      id={id}
      className={cn(
        "max-w-[18em] text-[31px] leading-[1.08] font-semibold tracking-[-0.032em] text-balance desk:text-[42px]",
        className,
      )}
    >
      {children}
    </h2>
  );
}

const lead =
  "max-w-[34em] text-[18px] leading-normal text-muted text-pretty desk:text-[20px]";
const band =
  "mx-auto flex w-full max-w-[1240px] flex-col gap-[22px] px-4 pt-16 desk:px-10 desk:pt-[88px]";
const button = "min-h-[46px] rounded-[11px] text-[16px]";
const big = "min-h-[54px] px-[26px] text-[17px]";
const stateKind = {
  ask: "draft",
  show: "preview",
  publish: "live",
  back: "live",
} as const;
const artStage: Record<Tab, ArtStage> = {
  ask: "draft",
  show: "preview",
  publish: "preview",
  back: "live",
};

function LandingPage({ locale }: { locale: Locale }) {
  const t = useTranslations("landing");
  const common = useTranslations("common");
  const [tab, setTab] = useState<Tab>("ask");
  const account = `/account?language=${locale}`;
  const register = `/account?language=${locale}&mode=register`;
  const art: ArtText = {
    label: t("demo.site.alt"),
    name: t("demo.site.name"),
    projects: t("demo.site.projects"),
    studio: t("demo.site.studio"),
    contact: t("demo.site.contact"),
    headlineA: t("demo.site.headlineA"),
    headlineB: t("demo.site.headlineB"),
    since: t("demo.site.since"),
  };
  return (
    <div>
      <main
        lang={locale}
        className="overflow-x-clip bg-bg text-[17px] leading-[1.55] text-ink"
      >
        <header className="mx-auto flex max-w-[1240px] items-center justify-between gap-6 px-4 py-3 desk:px-10 desk:py-[18px]">
          <Link href={locale === "tr" ? "/tr" : "/"} aria-label="Codomain">
            <Logo className="text-[17px] desk:text-[21px]" />
          </Link>
          <nav
            aria-label={t("nav.label")}
            className="hidden gap-7 desk:flex [&_a]:py-2.5 [&_a]:text-[16px] [&_a]:font-medium [&_a]:text-muted [&_a]:no-underline [&_a:hover]:text-ink"
          >
            <a href="#how">{t("nav.how")}</a>
            <a href="#solves">{t("nav.solves")}</a>
            <a href="#panel">{t("nav.panel")}</a>
            <a href="#faq">{t("nav.questions")}</a>
          </nav>
          <div className="flex items-center gap-2">
            <span
              role="group"
              aria-label={common("language")}
              className="inline-flex flex-none gap-0.5 rounded-xl border border-line bg-surface p-[3px] text-[13px] font-semibold desk:text-[14px]"
            >
              {(["tr", "en"] as const).map((code) => (
                <Link
                  key={code}
                  href={code === "tr" ? "/tr" : "/"}
                  hrefLang={code}
                  lang={code}
                  aria-label={common(`languages.${code}`)}
                  aria-current={code === locale ? "true" : undefined}
                  onClick={() => rememberCustomerLanguage(code)}
                  className={cn(
                    "inline-flex min-h-9 min-w-[30px] items-center justify-center rounded-[9px] px-[5px] no-underline desk:min-w-[38px] desk:px-2",
                    code === locale
                      ? "bg-primary text-bg hover:text-bg"
                      : "text-ink hover:text-ink",
                  )}
                >
                  {code.toUpperCase()}
                </Link>
              ))}
            </span>
            <Button
              asChild
              variant="quiet"
              className={cn(button, "hidden desk:inline-flex")}
            >
              <Link href={account}>{t("signIn")}</Link>
            </Button>
            <Button
              asChild
              variant="primary"
              className={cn(
                button,
                "px-2.5 text-[14px] desk:px-[18px] desk:text-[16px]",
              )}
            >
              <Link href={register}>{t("start")}</Link>
            </Button>
          </div>
        </header>

        <div className="mx-auto flex max-w-[1240px] flex-col gap-10 px-4 pt-9 pb-5 desk:gap-16 desk:px-10 desk:pt-16 desk:pb-10">
          <section className="flex max-w-[900px] flex-col gap-[26px]">
            <h1 className="text-[42px] leading-[1.05] font-semibold tracking-[-0.042em] text-balance desk:text-[68px] desk:leading-[1.02]">
              {t("hero.title")}
            </h1>
            <p className={lead}>{t("hero.lead")}</p>
            <div className="flex flex-wrap items-center gap-3">
              <Button asChild variant="primary" className={cn(button, big)}>
                <Link href={register}>{t("start")}</Link>
              </Button>
              <Button asChild className={cn(button, big)}>
                <a href="#how">{t("nav.how")}</a>
              </Button>
            </div>
          </section>

          <section
            aria-label={t("demo.label")}
            className="-mx-4 bg-soft px-4 pt-5 pb-7 desk:mx-0 desk:rounded-[28px] desk:p-7"
          >
            <div
              role="tablist"
              className="mb-6 flex gap-1.5 overflow-x-auto [scrollbar-width:none] desk:flex-wrap"
            >
              {tabs.map((name) => (
                <button
                  key={name}
                  type="button"
                  role="tab"
                  aria-selected={tab === name}
                  onClick={() => setTab(name)}
                  className={cn(
                    "min-h-[46px] flex-none cursor-pointer rounded-[11px] px-[13px] text-[16px] font-semibold desk:px-[18px]",
                    tab === name
                      ? "bg-surface text-ink"
                      : "text-muted hover:text-ink",
                  )}
                >
                  {t(`demo.tabs.${name}`)}
                </button>
              ))}
            </div>
            <div
              role="tabpanel"
              className="grid items-center gap-[22px] desk:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)] desk:gap-9"
            >
              <div
                aria-live="polite"
                className="flex min-h-[190px] flex-col justify-center gap-3.5 desk:min-h-[210px]"
              >
                <p className="max-w-[88%] self-end rounded-[18px_18px_5px_18px] bg-primary px-[18px] py-3.5 text-on-primary">
                  {t(`demo.${tab}.say`)}
                </p>
                <p className="max-w-[88%] self-start rounded-[18px_18px_18px_5px] bg-surface px-[18px] py-3.5">
                  {t(`demo.${tab}.answer`)}
                </p>
              </div>
              <div className="flex flex-col gap-3">
                <StatusMark
                  kind={stateKind[tab]}
                  className="gap-2.5 text-[17px] [&>i]:size-[17px] [&>i]:border-2"
                >
                  {t(`demo.${tab}.status`)}
                </StatusMark>
                <SiteArt stage={artStage[tab]} text={art} />
                <p className="text-[14px] text-muted">
                  {t(`demo.${tab}.note`)}
                </p>
              </div>
            </div>
          </section>
        </div>

        <section id="how" aria-labelledby="how-title" className={band}>
          <H2 id="how-title">{t("steps.title")}</H2>
          <p className={lead}>{t("steps.lead")}</p>
          <ol className="mt-[18px] grid gap-8 desk:grid-cols-4 desk:gap-7">
            {steps.map((step, index) => (
              <li
                key={step}
                className="flex flex-col gap-1 border-t-2 border-primary pt-4"
              >
                <span className="font-semibold text-primary">{index + 1}</span>
                <h3 className="text-[19px] font-semibold tracking-[-0.012em]">
                  {t(`steps.${step}`)}
                </h3>
                <p className="text-muted">{t(`steps.${step}Text`)}</p>
              </li>
            ))}
          </ol>
        </section>

        <section id="solves" aria-labelledby="solves-title" className={band}>
          <H2 id="solves-title">{t("solves.title")}</H2>
          <dl className="mt-3.5">
            {problems.map((n) => (
              <div
                key={n}
                className="grid gap-2.5 border-t border-line-strong py-[22px] desk:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)] desk:gap-12 desk:py-7"
              >
                <dt className="text-[21px] leading-tight font-semibold tracking-[-0.018em] text-balance desk:text-[24px]">
                  {t(`solves.q${n}`)}
                </dt>
                <dd className="text-[18px] text-muted">{t(`solves.a${n}`)}</dd>
              </div>
            ))}
          </dl>
        </section>

        <section id="panel" aria-labelledby="panel-title" className={band}>
          <H2 id="panel-title">{t("panel.title")}</H2>
          <p className={lead}>{t("panel.lead")}</p>
          <div className="mt-3.5 grid gap-8 desk:grid-cols-3 desk:gap-6">
            {(
              [
                ["draft", "draft"],
                ["preview", "preview"],
                ["live", "live"],
              ] as const
            ).map(([name, kind]) => (
              <figure key={name} className="m-0 flex flex-col gap-3.5">
                <StatusMark
                  kind={kind}
                  className="gap-2.5 text-[17px] [&>i]:size-[17px] [&>i]:border-2"
                >
                  {t(`panel.${name}`)}
                </StatusMark>
                <SiteArt stage={name} text={art} />
                <figcaption className="text-muted">
                  {t(`panel.${name}Text`)}
                </figcaption>
              </figure>
            ))}
          </div>
        </section>

        <section
          className={cn(
            band,
            "grid gap-11 desk:grid-cols-2 desk:items-start desk:gap-16",
          )}
        >
          <div className="flex flex-col gap-5">
            <H2 className="text-[31px] desk:text-[30px]">{t("works.title")}</H2>
            <p className="max-w-[28em] text-muted">{t("works.text")}</p>
          </div>
          <div className="flex flex-col gap-5">
            <H2 className="text-[31px] desk:text-[30px]">{t("free.title")}</H2>
            <ul>
              <li className="border-t border-line py-2.5">
                <b>{t("free.sitesValue")}</b> {t("free.sitesText")}
              </li>
              <li className="border-t border-line py-2.5">
                <b>{t("free.storageValue")}</b> {t("free.storageText")}
              </li>
              <li className="border-t border-line py-2.5">
                {t("free.trafficLabel")} <b>{t("free.trafficValue")}</b>{" "}
                {t("free.trafficText")}
              </li>
              <li className="border-t border-line py-2.5">
                {t("free.versionsLabel")} <b>{t("free.versionsValue")}</b>{" "}
                {t("free.versionsText")}
              </li>
            </ul>
            <p className="text-caption text-muted">{t("free.note")}</p>
          </div>
        </section>

        <section id="faq" aria-labelledby="faq-title" className={band}>
          <H2 id="faq-title">{t("faq.title")}</H2>
          <div>
            {questions.map((n) => (
              <details
                key={n}
                open={n === "1"}
                className="border-t border-line-strong py-1.5"
              >
                <summary className="cursor-pointer py-4 text-[20px] font-semibold tracking-[-0.012em]">
                  {t(`faq.q${n}`)}
                </summary>
                <p className="max-w-[40em] pb-5 text-muted">{t(`faq.a${n}`)}</p>
              </details>
            ))}
          </div>
        </section>

        <section className="relative mx-4 mt-[72px] flex max-w-[1160px] flex-col items-start gap-7 overflow-hidden rounded-3xl bg-[#0f5138] px-6 pt-11 pb-[190px] text-white desk:mx-auto desk:mt-[104px] desk:rounded-[32px] desk:px-14 desk:py-[72px]">
          <h2 className="relative max-w-[9em] text-[38px] leading-[1.08] font-semibold tracking-[-0.032em] text-balance desk:text-[52px]">
            {t("cta")}
          </h2>
          <Button
            asChild
            className={cn(
              button,
              big,
              "relative border-white bg-white text-[#14201a] hover:bg-white hover:text-[#14201a]",
            )}
          >
            <Link href={register}>{t("start")}</Link>
          </Button>
          <svg
            aria-hidden="true"
            viewBox="0 0 32 32"
            fill="none"
            className="absolute -right-10 -bottom-[120px] size-[300px] text-[#2b7354] desk:top-[-60px] desk:-right-[70px] desk:bottom-auto desk:size-[520px]"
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
        </section>

        <footer
          aria-label={t("footer.label")}
          className="mx-auto flex max-w-[1240px] flex-col flex-wrap justify-between gap-5 px-4 py-9 desk:flex-row desk:px-10 desk:py-12"
        >
          <Logo />
          <span className="flex items-center gap-6">
            <Link href={register}>{t("footer.terms")}</Link>
            <Link href={account}>{t("signIn")}</Link>
          </span>
        </footer>
      </main>
    </div>
  );
}
